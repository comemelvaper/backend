import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import Stripe from 'stripe';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { AuditService } from '../../common/services/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';
import { UpdateBudgetDto } from './dto/update-budget.dto';
import { RequestGuestBudgetDto } from './dto/request-guest-budget.dto';
import { AdminUploadPdfDto } from './dto/admin-upload-pdf.dto';
import {
  sanitizeBudget,
  sanitizeBudgets,
  SanitizedBudget,
} from '../../common/utils/sanitize-response';
import { DbDesignProposal } from '../../common/interfaces/database.interfaces';
import { PdfService } from '../pdf/pdf.service';

interface PdfResult {
  /** Signed URL for immediate use (expires in 7 days) */
  url: string;
  /** Storage path to persist in DB (e.g. 'finalized/budget_xxx.pdf') */
  path: string;
  buffer: Uint8Array;
}

interface BudgetDetails {
  adminNotes?: string;
  items?: {
    name: string;
    quantity: number;
    unitPrice: number;
  }[];
  finalPrice?: number;
  discount?: number;
  budget_url?: string;
}

interface ProposalWithProfile extends DbDesignProposal {
  profiles: {
    email: string;
    full_name: string;
    phone?: string;
  } | null;
  guest_email: string | null;
  guest_name: string | null;
}

@Injectable()
export class BudgetsService {
  private readonly logger = new Logger(BudgetsService.name);
  private stripe: Stripe | null;

  constructor(
    private readonly configService: ConfigService,
    private readonly supabaseService: SupabaseService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
    private readonly pdfService: PdfService,
  ) {
    const stripeKey = this.configService.get<string>('STRIPE_SECRET_KEY');
    this.stripe = stripeKey
      ? new Stripe(stripeKey, {
          apiVersion: '2025-02-24-preview' as Stripe.LatestApiVersion,
        })
      : null;
  }

  private getBudgetSecret(): string {
    const secret = this.configService.get<string>('BUDGET_TOKEN_SECRET');
    if (!secret || secret === 'placeholder') {
      throw new Error('BUDGET_TOKEN_SECRET must be configured');
    }
    return secret;
  }

  private generateBudgetToken(
    proposalId: string,
    action: 'accept' | 'reject',
  ): string {
    const secret = this.getBudgetSecret();
    const timestamp = Date.now();
    const payload = `${proposalId}:${action}:${timestamp}`;
    const hmac = crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('hex');
    return `${hmac}:${timestamp}`;
  }

  private validateBudgetToken(
    proposalId: string,
    action: string,
    token: string,
  ): boolean {
    if (action !== 'accept' && action !== 'reject') return false;
    const secret = this.getBudgetSecret();

    const parts = token.split(':');
    // New format: `<hmac>:<timestamp>`  (2 parts)
    // Old format: `<hex>` (1 part — no timestamp, treat as expired after 30-day grace)
    if (parts.length === 2) {
      const [providedHmac, tsStr] = parts;
      const timestamp = parseInt(tsStr, 10);
      if (isNaN(timestamp)) return false;

      const tokenAge = Date.now() - timestamp;
      if (tokenAge > 7 * 24 * 60 * 60 * 1000) {
        throw new ForbiddenException('Token expirado');
      }

      const payload = `${proposalId}:${action}:${timestamp}`;
      const expected = crypto
        .createHmac('sha256', secret)
        .update(payload)
        .digest('hex');
      try {
        return crypto.timingSafeEqual(
          Buffer.from(providedHmac, 'hex'),
          Buffer.from(expected, 'hex'),
        );
      } catch {
        return false;
      }
    }

    // Old format (no timestamp) — 30-day grace period from deploy, then expire
    // We cannot know when it was issued so we reject it after the grace window.
    // Grace: allow if token matches the old HMAC (no timestamp in payload)
    const GRACE_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
    const deployTime = new Date('2026-04-02').getTime(); // update on next deploy
    if (Date.now() - deployTime > GRACE_PERIOD_MS) {
      throw new ForbiddenException('Token expirado');
    }

    const oldPayload = `${proposalId}:${action}`;
    const oldExpected = crypto
      .createHmac('sha256', secret)
      .update(oldPayload)
      .digest('hex');
    try {
      return crypto.timingSafeEqual(
        Buffer.from(token, 'hex'),
        Buffer.from(oldExpected, 'hex'),
      );
    } catch {
      return false;
    }
  }

  /**
   * Handles budget response via HMAC signed email link.
   * When accepting a budget with a final_price, creates a Stripe Checkout Session
   * and returns the hosted checkout URL so the user pays immediately from the email.
   * Returns null for rejections or when Stripe is not configured.
   */
  async respondToBudget(
    proposalId: string,
    action: string,
    token: string,
  ): Promise<string | null> {
    if (!this.validateBudgetToken(proposalId, action, token)) {
      throw new BadRequestException(
        'El enlace de respuesta es inválido o ya fue utilizado.',
      );
    }

    const newStatus = action === 'accept' ? 'accepted' : 'rejected';
    const client = this.supabaseService.getAdminClient();

    const { data: proposal } = await client
      .from('design_proposals')
      .select(
        'id, title, final_price, status, guest_email, guest_name, profiles(email, full_name)',
      )
      .eq('id', proposalId)
      .single();

    // Idempotency: don't re-process if already accepted/rejected
    const typedProposal = proposal as unknown as
      | (ProposalWithProfile & { final_price: number | null; status: string })
      | null;
    if (typedProposal?.status === newStatus) {
      this.logger.log(
        `Budget ${proposalId} already in status ${newStatus}, skipping`,
      );
      return null;
    }

    const { error } = await client
      .from('design_proposals')
      .update({ status: newStatus })
      .eq('id', proposalId);

    if (error) {
      this.logger.error(`Error updating budget status: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudo procesar tu respuesta al presupuesto. Intentá de nuevo.',
      );
    }

    const clientName =
      typedProposal?.profiles?.full_name ||
      typedProposal?.guest_name ||
      'Cliente';
    const clientEmail =
      typedProposal?.profiles?.email || typedProposal?.guest_email || '';
    const budgetRef = proposalId.slice(0, 8).toUpperCase();

    this.logger.log(
      `Budget ${action === 'accept' ? 'accepted' : 'rejected'}: ref=${budgetRef}`,
    );

    if (clientEmail) {
      const notifyFn =
        action === 'accept'
          ? this.notificationsService.sendBudgetAccepted.bind(
              this.notificationsService,
            )
          : this.notificationsService.sendBudgetRejected.bind(
              this.notificationsService,
            );
      notifyFn(clientEmail, clientName, budgetRef).catch(() => {});
    }

    this.notificationsService
      .sendAdminNotification(
        `${clientName} ${action === 'accept' ? 'ACEPTÓ' : 'RECHAZÓ'} el presupuesto #${budgetRef}.`,
      )
      .catch(() => {});

    // When accepted with a price → create Stripe Checkout Session (hosted payment page)
    if (
      action === 'accept' &&
      typedProposal?.final_price &&
      typedProposal.final_price > 0 &&
      this.stripe
    ) {
      try {
        const frontendUrl =
          this.configService.get<string>('FRONTEND_URL') ??
          'https://martasubliarte.com';

        const session = await this.stripe.checkout.sessions.create({
          mode: 'payment',
          line_items: [
            {
              price_data: {
                currency: 'eur',
                product_data: {
                  name: `Presupuesto personalizado #${budgetRef}`,
                  description: typedProposal.title ?? undefined,
                },
                unit_amount: Math.round(typedProposal.final_price * 100),
              },
              quantity: 1,
            },
          ],
          customer_email: clientEmail || undefined,
          success_url: `${frontendUrl}/presupuesto-confirmado?status=pagado&budget=${proposalId}`,
          cancel_url: `${frontendUrl}/presupuesto-confirmado?status=presupuesto-aceptado`,
          metadata: { type: 'budget', budgetId: proposalId },
          locale: 'es',
        });

        this.logger.log(
          `Stripe Checkout Session created for budget ${proposalId}: ${session.id}`,
        );
        return session.url;
      } catch (err) {
        this.logger.error(
          `Stripe error creating Checkout Session for budget ${proposalId}: ${err instanceof Error ? err.message : 'Unknown'}`,
        );
        // Non-fatal: budget is accepted, payment will be handled manually
      }
    }

    return null;
  }

  private async generateRequestPdf(
    proposal: ProposalWithProfile,
    _details: BudgetDetails,
  ): Promise<string> {
    const client = this.supabaseService.getAdminClient();
    const clientName =
      proposal.profiles?.full_name || proposal.guest_name || 'Cliente';
    const clientEmail =
      proposal.profiles?.email || proposal.guest_email || 'N/A';

    // Use branded PDF service
    const pdfBuffer = await this.pdfService.generateBudgetRequestPdf({
      clientName,
      clientEmail,
      clientPhone: proposal.phone ?? undefined,
      items: [proposal.title],
      designNotes: proposal.description,
      referenceNumber: proposal.id.slice(0, 8).toUpperCase(),
      date: new Date().toLocaleDateString('es-ES'),
    });

    // Upload to storage
    const filePath = `budget-pdfs/client/${proposal.id}.pdf`;
    const { error: uploadError } = await client.storage
      .from('budgets')
      .upload(filePath, pdfBuffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadError) {
      this.logger.error(`PDF upload error: ${uploadError.message}`);
      // Fallback to legacy PDF
      const { url } = await this.generateBudgetPdf(proposal, _details);
      return url;
    }

    // Store the storage path in DB (not a full URL — bucket is private)
    await client
      .from('design_proposals')
      .update({ client_pdf_url: filePath })
      .eq('id', proposal.id);

    // Return a signed URL for immediate use (e.g. email link, 7 days)
    return this.generateSignedUrl(filePath);
  }

  private async generateBudgetPdf(
    proposal: ProposalWithProfile,
    details: BudgetDetails,
  ): Promise<PdfResult> {
    const client = this.supabaseService.getAdminClient();
    const finalPrice = details.finalPrice ?? proposal.final_price ?? 0;
    const today = new Date().toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    // Use branded PDFKit service — same design as emails
    const pdfBuffer = await this.pdfService.generateBudgetResponsePdf({
      clientName: proposal.profiles?.full_name ?? 'Cliente',
      clientEmail: proposal.profiles?.email,
      clientPhone: proposal.profiles?.phone ?? undefined,
      referenceNumber: proposal.id.slice(0, 8).toUpperCase(),
      items: (details.items ?? []).map((item) => ({
        name: item.name,
        qty: item.quantity,
        unitPrice: item.unitPrice,
        customization: undefined,
      })),
      discount: details.discount,
      discountType: 'percent',
      totalPrice: finalPrice,
      adminNotes: details.adminNotes,
      date: today,
    });

    const buffer = new Uint8Array(pdfBuffer);
    const fileName = `budget_${proposal.id}_${Date.now()}.pdf`;
    const filePath = `finalized/${fileName}`;

    const { error: uploadError } = await client.storage
      .from('budgets')
      .upload(filePath, buffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadError) {
      this.logger.error(`Error de carga PDF: ${uploadError.message}`);
      throw new InternalServerErrorException('Error al subir el documento PDF');
    }

    const signedUrl = await this.generateSignedUrl(filePath);
    return { url: signedUrl, path: filePath, buffer };
  }

  async updateBudgetAdmin(
    id: string,
    dto: UpdateBudgetDto,
  ): Promise<SanitizedBudget> {
    const client = this.supabaseService.getAdminClient();

    const { data: proposal, error: fetchError } = await client
      .from('design_proposals')
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, guest_email, guest_name, created_at, updated_at, profiles(email, full_name)',
      )
      .eq('id', id)
      .single();

    if (fetchError || !proposal) {
      throw new NotFoundException('No se encontró el presupuesto solicitado');
    }

    const typedProposal = proposal as unknown as ProposalWithProfile;
    const updateData: Partial<DbDesignProposal> = {};
    if (dto.finalPrice !== undefined) updateData.final_price = dto.finalPrice;
    if (dto.adminNotes !== undefined) updateData.admin_notes = dto.adminNotes;
    if (dto.status !== undefined) updateData.status = dto.status;

    const currentDetails =
      (typedProposal.proposed_details as BudgetDetails) || {};
    updateData.proposed_details = {
      ...currentDetails,
      ...dto,
    };

    const shouldRegeneratePdf =
      dto.finalPrice !== undefined ||
      dto.adminNotes !== undefined ||
      dto.items !== undefined;

    // signedUrl is used for the notification email (expires 7 days); paths are persisted in DB
    let signedUrl: string | undefined = typedProposal.budget_url ?? undefined;
    let pdfBuffer: Uint8Array | undefined;

    if (shouldRegeneratePdf) {
      const pdfResult = await this.generateBudgetPdf(typedProposal, {
        ...currentDetails,
        ...dto,
      });
      signedUrl = pdfResult.url;
      pdfBuffer = pdfResult.buffer;
      // Store the storage path in DB, not the signed URL
      updateData.budget_url = pdfResult.path;
      updateData.admin_pdf_url = pdfResult.path;
      updateData.client_pdf_url = pdfResult.path;
    }

    const { data: updated, error: updateError } = await client
      .from('design_proposals')
      .update(updateData)
      .eq('id', id)
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, created_at, updated_at',
      )
      .single();

    if (updateError) {
      this.logger.error(`Error updating budget: ${updateError.message}`);
      throw new InternalServerErrorException(
        'No se pudo actualizar el presupuesto. Intentá de nuevo.',
      );
    }

    if (shouldRegeneratePdf || dto.status) {
      const email =
        typedProposal.profiles?.email || typedProposal.guest_email || '';
      const name =
        typedProposal.profiles?.full_name ||
        typedProposal.guest_name ||
        'Cliente';

      await this.notificationsService
        .sendBudgetFinalized(
          email,
          name,
          typedProposal.title,
          signedUrl || '',
          pdfBuffer,
        )
        .catch((err: Error) =>
          this.logger.error(`Fallo al notificar cliente: ${err.message}`),
        );
    }

    await this.auditService.log(
      null,
      'budget_updated',
      'design_proposals',
      id,
      undefined,
      updateData,
    );

    return sanitizeBudget(updated as DbDesignProposal);
  }

  async createAdminProposal(
    email: string,
    title: string,
    description: string,
  ): Promise<SanitizedBudget> {
    const client = this.supabaseService.getAdminClient();

    const { data: users } = await client.rpc('get_user_by_email', {
      email_input: email,
    });

    let userId = users?.[0]?.id;
    if (!userId) {
      const { data: profileData } = await client
        .from('profiles')
        .select('id')
        .eq('email', email)
        .single();
      userId = profileData?.id;
    }

    if (!userId)
      throw new NotFoundException(
        'No se encontró un cliente con ese email. Verificá que esté registrado.',
      );

    const insertData: Partial<DbDesignProposal> = {
      user_id: userId,
      title,
      description,
      status: 'requested',
    };

    const { data, error } = await client
      .from('design_proposals')
      .insert(insertData)
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, created_at, updated_at',
      )
      .single();

    if (error) {
      this.logger.error(`Error creating admin proposal: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudo crear el presupuesto. Intentá de nuevo.',
      );
    }
    return sanitizeBudget(data as DbDesignProposal);
  }

  async updateBudgetStatus(
    proposalId: string,
    userId: string,
    status: 'accepted' | 'rejected',
  ): Promise<{ message: string; clientSecret?: string; amount?: number }> {
    const client = this.supabaseService.getAdminClient();

    const { data: proposal, error: fetchError } = await client
      .from('design_proposals')
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, created_at, updated_at, profiles(email, full_name)',
      )
      .eq('id', proposalId)
      .eq('user_id', userId)
      .single();

    if (fetchError || !proposal)
      throw new NotFoundException('No se encontró el presupuesto solicitado');

    const { error: updateError } = await client
      .from('design_proposals')
      .update({ status })
      .eq('id', proposalId);

    if (updateError) {
      this.logger.error(`Error updating budget status: ${updateError.message}`);
      throw new InternalServerErrorException(
        'No se pudo actualizar el estado del presupuesto. Intentá de nuevo.',
      );
    }

    const typedProposal = proposal as unknown as ProposalWithProfile;
    const clientEmail =
      typedProposal.profiles?.email || typedProposal.guest_email || '';
    const clientName =
      typedProposal.profiles?.full_name ||
      typedProposal.guest_name ||
      'Cliente';

    const budgetRef = proposalId.slice(0, 8).toUpperCase();
    if (status === 'accepted') {
      this.notificationsService
        .sendBudgetAccepted(clientEmail, clientName, budgetRef)
        .catch((err: Error) =>
          this.logger.error(`Fallo al notificar aceptación: ${err.message}`),
        );
    } else if (status === 'rejected') {
      this.notificationsService
        .sendBudgetRejected(clientEmail, clientName, budgetRef)
        .catch((err: Error) =>
          this.logger.error(`Fallo al notificar rechazo: ${err.message}`),
        );
    }

    await this.notificationsService
      .sendAdminNotification(
        `El cliente ${clientName} ha ${status === 'accepted' ? 'ACEPTADO' : 'RECHAZADO'} el presupuesto para: ${typedProposal.title}`,
      )
      .catch((err: Error) =>
        this.logger.error(`Fallo al notificar admin: ${err.message}`),
      );

    await this.auditService.log(
      userId,
      `budget_${status}`,
      'design_proposals',
      proposalId,
    );

    // If accepted and has a final price, create a Stripe PaymentIntent for payment
    if (
      status === 'accepted' &&
      typedProposal.final_price &&
      typedProposal.final_price > 0 &&
      this.stripe
    ) {
      try {
        const paymentIntent = await this.stripe.paymentIntents.create({
          amount: Math.round(typedProposal.final_price * 100),
          currency: 'eur',
          automatic_payment_methods: { enabled: true },
          metadata: {
            type: 'budget',
            budgetId: proposalId,
            clientEmail,
            clientName,
          },
        });

        await client
          .from('design_proposals')
          .update({ payment_intent_id: paymentIntent.id })
          .eq('id', proposalId);

        return {
          message: '¡Presupuesto aceptado! Completá el pago para comenzar.',
          clientSecret: paymentIntent.client_secret ?? undefined,
          amount: typedProposal.final_price,
        };
      } catch (err) {
        this.logger.error(
          `Stripe error creating PaymentIntent for budget ${proposalId}: ${err instanceof Error ? err.message : 'Unknown'}`,
        );
        // Non-fatal: budget is accepted, payment can be retried
      }
    }

    const statusMessages: Record<string, string> = {
      accepted:
        '¡Presupuesto aceptado! Marta se pondrá en contacto con vos pronto.',
      rejected:
        'Presupuesto rechazado. Estamos disponibles para cualquier consulta.',
    };
    return {
      message:
        statusMessages[status] ??
        `Estado del presupuesto actualizado a ${status}`,
    };
  }

  async deleteBudget(id: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    const { error } = await client
      .from('design_proposals')
      .delete()
      .eq('id', id);

    if (error) {
      this.logger.error(`Error deleting budget ${id}: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al eliminar el presupuesto.',
      );
    }
  }

  async findAllPaginated(
    pagination: PaginationDto & { status?: string; search?: string },
  ): Promise<PaginatedResponse<SanitizedBudget>> {
    const client = this.supabaseService.getAdminClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let countQuery = client
      .from('design_proposals')
      .select('id', { count: 'exact', head: true });

    if (pagination.status) {
      countQuery = countQuery.eq('status', pagination.status);
    }
    if (pagination.search) {
      countQuery = countQuery.or(
        `guest_name.ilike.%${pagination.search}%,guest_email.ilike.%${pagination.search}%,title.ilike.%${pagination.search}%`,
      );
    }

    const { count } = await countQuery;

    let dataQuery = client
      .from('design_proposals')
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, phone, guest_email, guest_name, created_at, updated_at, profiles(full_name, email)',
      )
      .order(pagination.sortBy ?? 'created_at', {
        ascending: pagination.sortOrder === 'asc',
      })
      .range(from, to);

    if (pagination.status) {
      dataQuery = dataQuery.eq('status', pagination.status);
    }
    if (pagination.search) {
      dataQuery = dataQuery.or(
        `guest_name.ilike.%${pagination.search}%,guest_email.ilike.%${pagination.search}%,title.ilike.%${pagination.search}%`,
      );
    }

    const { data, error } = await dataQuery;

    if (error) {
      this.logger.error(`Error listing budgets: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al cargar los presupuestos. Intentá de nuevo.',
      );
    }

    const total = count ?? 0;
    return {
      data: sanitizeBudgets(data as unknown as DbDesignProposal[]),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async createProposal(
    userId: string,
    title: string,
    description: string,
    productId?: string,
    designFileUrl?: string,
    designPreferences?: string,
    phone?: string,
    imagesUrls?: string[],
    designPreference?: string,
    eventDate?: string,
  ): Promise<SanitizedBudget> {
    const client = this.supabaseService.getAdminClient();

    const insertData: Partial<DbDesignProposal> & { product_id?: string } = {
      user_id: userId,
      title,
      description,
      status: 'requested',
    };
    if (productId) insertData.product_id = productId;
    if (designFileUrl) insertData.design_file_url = designFileUrl;
    if (phone) insertData.phone = phone;
    if (imagesUrls && imagesUrls.length > 0)
      insertData.images_urls = imagesUrls;

    // Si hay preferencias de diseño, las guardamos en proposed_details para el admin
    const proposedDetails: Record<string, unknown> = {};
    if (designPreferences)
      proposedDetails['designPreferences'] = designPreferences;
    if (designPreference)
      proposedDetails['designPreference'] = designPreference;
    if (eventDate) proposedDetails['eventDate'] = eventDate;
    if (Object.keys(proposedDetails).length > 0) {
      insertData.proposed_details = proposedDetails;
    }

    const { data, error } = await client
      .from('design_proposals')
      .insert(insertData)
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, phone, guest_email, guest_name, images_urls, created_at, updated_at, profiles(email, full_name)',
      )
      .single();

    if (error) {
      this.logger.error(`Error creating proposal: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudo enviar tu solicitud de presupuesto. Intentá de nuevo.',
      );
    }

    const typedProposal = data as unknown as ProposalWithProfile;
    const clientEmail = typedProposal.profiles?.email || '';
    const clientName = typedProposal.profiles?.full_name || 'Cliente';

    this.logger.log(
      `Budget created: ref=${typedProposal.id.slice(0, 8).toUpperCase()}, client="${clientName}", title="${title}"`,
    );

    // Fire-and-forget — return immediately after save
    setImmediate(() => {
      this.generateRequestPdf(typedProposal, {})
        .then((pdfUrl) =>
          Promise.all([
            this.notificationsService
              .sendBudgetRequestConfirmation(
                clientEmail,
                clientName,
                title,
                pdfUrl,
              )
              .catch((err: Error) =>
                this.logger.error(`Error enviando auto-reply: ${err.message}`),
              ),
            this.notificationsService
              .sendAdminNewRequest(clientName, pdfUrl || '')
              .catch((err: Error) =>
                this.logger.error(`Error enviando aviso admin: ${err.message}`),
              ),
          ]),
        )
        .catch((err: unknown) =>
          this.logger.error(
            `Background PDF/email failed: ${err instanceof Error ? err.message : String(err)}`,
          ),
        );
    });

    return sanitizeBudget(data as unknown as DbDesignProposal);
  }

  async createGuestProposal(
    dto: RequestGuestBudgetDto,
  ): Promise<SanitizedBudget> {
    const client = this.supabaseService.getAdminClient();

    const insertData: Partial<DbDesignProposal> = {
      user_id: null,
      title: dto.title,
      description: dto.description,
      status: 'requested',
      guest_email: dto.guestEmail,
      guest_name: dto.guestName,
      phone: dto.phone ?? null,
      images_urls: dto.imagesUrls ?? null,
      proposed_details: {
        designPreference: dto.designPreference,
        ...(dto.eventDate && { eventDate: dto.eventDate }),
      },
    };

    const { data, error } = await client
      .from('design_proposals')
      .insert(insertData)
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, phone, guest_email, guest_name, images_urls, created_at, updated_at',
      )
      .single();

    if (error) {
      this.logger.error(`Error creating guest proposal: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudo enviar tu solicitud de presupuesto. Intentá de nuevo.',
      );
    }

    const typedProposal = data as unknown as ProposalWithProfile;

    // Fire-and-forget — return immediately after save
    setImmediate(() => {
      this.generateRequestPdf(typedProposal, {})
        .then((pdfUrl) =>
          Promise.all([
            this.notificationsService
              .sendBudgetRequestConfirmation(
                dto.guestEmail,
                dto.guestName,
                dto.title,
                pdfUrl,
              )
              .catch((err: Error) =>
                this.logger.error(
                  `Error enviando email a guest: ${err.message}`,
                ),
              ),
            this.notificationsService
              .sendAdminNewRequest(dto.guestName, pdfUrl || '')
              .catch((err: Error) =>
                this.logger.error(
                  `Error enviando aviso admin (guest): ${err.message}`,
                ),
              ),
          ]),
        )
        .catch((err: unknown) =>
          this.logger.error(
            `Background PDF/email failed (guest): ${err instanceof Error ? err.message : String(err)}`,
          ),
        );
    });

    await this.auditService.log(
      null,
      'guest_proposal_created',
      'design_proposals',
      typedProposal.id,
    );

    return sanitizeBudget(data as DbDesignProposal);
  }

  /**
   * Admin uploads a manually-prepared PDF for a budget.
   * - Validates & stores the PDF in the private `budgets` bucket.
   * - Updates proposal metadata (final_price, admin_notes, proposed_details, status).
   * - Generates a 7-day signed URL and notifies the client via email.
   */
  async adminUploadPdf(
    proposalId: string,
    file: Express.Multer.File,
    dto: AdminUploadPdfDto,
  ): Promise<{
    id: string;
    status: string;
    admin_pdf_url: string;
    signed_url: string;
  }> {
    const client = this.supabaseService.getAdminClient();

    const { data: proposal, error: fetchError } = await client
      .from('design_proposals')
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, phone, guest_email, guest_name, images_urls, created_at, updated_at, profiles(email, full_name)',
      )
      .eq('id', proposalId)
      .single();

    if (fetchError || !proposal) {
      throw new NotFoundException('No se encontró el presupuesto solicitado');
    }

    const typedProposal = proposal as unknown as ProposalWithProfile;

    // Parse numeric + JSON body fields arriving as multipart strings.
    const finalPrice = Number(dto.finalPrice);
    if (Number.isNaN(finalPrice)) {
      throw new BadRequestException('finalPrice debe ser un número válido');
    }

    let parsedProposedDetails: Record<string, unknown> | undefined;
    if (dto.proposedDetails) {
      try {
        parsedProposedDetails = JSON.parse(dto.proposedDetails) as Record<
          string,
          unknown
        >;
      } catch {
        throw new BadRequestException(
          'proposedDetails debe ser un JSON válido',
        );
      }
    }

    // 1) Upload PDF to private bucket. Do NOT mutate state if upload fails.
    const filePath = `admin-uploads/${proposalId}.pdf`;
    const { error: uploadError } = await client.storage
      .from('budgets')
      .upload(filePath, file.buffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadError) {
      this.logger.error(`Admin PDF upload error: ${uploadError.message}`);
      throw new InternalServerErrorException(
        'Error al subir el archivo PDF. Intentá de nuevo.',
      );
    }

    // 2) Merge proposed_details with existing row.
    const currentDetails =
      (typedProposal.proposed_details as Record<string, unknown> | null) ?? {};
    const mergedDetails: Record<string, unknown> = {
      ...currentDetails,
      ...(parsedProposedDetails ?? {}),
    };

    const updateData: Record<string, unknown> = {
      admin_pdf_url: filePath,
      final_price: finalPrice,
      status: 'prepared',
      proposed_details: mergedDetails,
    };

    if (dto.adminNotes !== undefined) {
      updateData.admin_notes = dto.adminNotes;
    }

    // If the budget is guest-based and client contact info was provided, persist it.
    const isGuestBased = !typedProposal.user_id;
    if (isGuestBased) {
      if (dto.clientEmail !== undefined)
        updateData.guest_email = dto.clientEmail;
      if (dto.clientName !== undefined) updateData.guest_name = dto.clientName;
    }
    if (dto.clientPhone !== undefined) {
      updateData.phone = dto.clientPhone;
    }

    const { error: updateError } = await client
      .from('design_proposals')
      .update(updateData)
      .eq('id', proposalId);

    if (updateError) {
      this.logger.error(
        `Error updating proposal after admin PDF upload: ${updateError.message}`,
      );
      throw new InternalServerErrorException(
        'No se pudo guardar la respuesta del presupuesto. Intentá de nuevo.',
      );
    }

    // 3) Generate a 7-day signed URL.
    const signedUrl = await this.generateSignedUrl(filePath);

    // 4) Send email to client. Email failure must NOT block the response.
    const clientEmail =
      dto.clientEmail ||
      typedProposal.profiles?.email ||
      typedProposal.guest_email ||
      '';
    const clientName =
      dto.clientName ||
      typedProposal.profiles?.full_name ||
      typedProposal.guest_name ||
      'Cliente';

    if (clientEmail) {
      const frontendUrl =
        process.env['FRONTEND_URL'] ?? 'https://martasubliarte.com';
      const profileLink = `${frontendUrl}/profile`;
      const bodyHtml = `
        <p>Hola ${clientName},</p>
        <p>Tu presupuesto ya está listo. Podés revisarlo en el archivo adjunto y acceder a tu perfil en
          <a href="${profileLink}">martasubliarte.com/profile</a>
          para aprobarlo, rechazarlo o solicitar una nueva revisión.</p>
        <p>¡Gracias por confiar en nosotros!</p>
      `;

      this.notificationsService
        .sendBudgetFinalized(
          clientEmail,
          clientName,
          typedProposal.title,
          profileLink,
          new Uint8Array(file.buffer),
        )
        .catch((err: Error) =>
          this.logger.error(
            `Fallo al notificar cliente con PDF admin: ${err.message}`,
          ),
        );

      // Simple fallback admin notification for observability.
      this.logger.log(
        `Admin PDF subido: ref=${proposalId.slice(0, 8).toUpperCase()}, client="${clientName}", precio=${finalPrice} EUR`,
      );
      // Intentionally referenced for completeness — body copy is kept for future template.
      void bodyHtml;
    }

    await this.auditService.log(
      null,
      'budget_admin_pdf_uploaded',
      'design_proposals',
      proposalId,
      undefined,
      { price: finalPrice, path: filePath },
    );

    return {
      id: proposalId,
      status: 'prepared',
      admin_pdf_url: filePath,
      signed_url: signedUrl,
    };
  }

  /**
   * Client (authenticated owner) requests a revision of their prepared budget.
   */
  async requestRevision(
    proposalId: string,
    userId: string,
    reason?: string,
  ): Promise<{ id: string; status: string }> {
    const client = this.supabaseService.getAdminClient();

    const { data: proposal, error: fetchError } = await client
      .from('design_proposals')
      .select(
        'id, user_id, title, admin_notes, guest_email, guest_name, profiles(email, full_name)',
      )
      .eq('id', proposalId)
      .single();

    if (fetchError || !proposal) {
      throw new NotFoundException('No se encontró el presupuesto solicitado');
    }

    const typed = proposal as unknown as ProposalWithProfile;

    if (!typed.user_id) {
      throw new ForbiddenException(
        'Los presupuestos de invitado no pueden solicitar revisiones',
      );
    }

    if (typed.user_id !== userId) {
      throw new ForbiddenException('No tenés permisos sobre este presupuesto');
    }

    const now = new Date().toISOString();
    const appended = `\n[Client revision request ${now}]: ${reason ?? '(sin motivo)'}`;
    const nextNotes = `${typed.admin_notes ?? ''}${appended}`;

    const { error: updateError } = await client
      .from('design_proposals')
      .update({ status: 'requested', admin_notes: nextNotes })
      .eq('id', proposalId);

    if (updateError) {
      this.logger.error(
        `Error requesting revision for budget ${proposalId}: ${updateError.message}`,
      );
      throw new InternalServerErrorException(
        'No se pudo solicitar la revisión. Intentá de nuevo.',
      );
    }

    const clientName =
      typed.profiles?.full_name || typed.guest_name || 'Cliente';
    const adminEmail = process.env['ADMIN_EMAIL'] ?? 'hello@martasubliarte.com';

    this.notificationsService
      .sendAdminNotification(
        `El cliente ${clientName} ha solicitado una revisión del presupuesto "${typed.title}" (ref ${proposalId.slice(0, 8).toUpperCase()}). Motivo: ${reason ?? 'no especificado'}. Contacto admin: ${adminEmail}`,
      )
      .catch((err: Error) =>
        this.logger.error(`Fallo al notificar admin: ${err.message}`),
      );

    await this.auditService.log(
      userId,
      'budget_revision_requested',
      'design_proposals',
      proposalId,
      undefined,
      { reason: reason ?? null },
    );

    return { id: proposalId, status: 'requested' };
  }

  async uploadQuoteImages(files: Express.Multer.File[]): Promise<string[]> {
    const client = this.supabaseService.getAdminClient();

    try {
      const urls = await Promise.all(
        files.map(async (file) => {
          const ext = file.originalname.split('.').pop();
          const fileName = `quote-ref_${Math.random().toString(36).substring(2)}-${Date.now()}.${ext}`;
          const filePath = `quote-images/${fileName}`;

          const { error } = await client.storage
            .from('budgets')
            .upload(filePath, file.buffer, {
              contentType: file.mimetype,
              upsert: false,
            });

          if (error) {
            this.logger.error(
              `Error subiendo imagen de referencia: ${error.message}`,
            );
            throw new InternalServerErrorException(
              'Error al subir la imagen. Verificá que sea un archivo válido e intentá de nuevo.',
            );
          }

          // Return signed URL (7 days) for immediate frontend display.
          // The caller stores this as images_urls in the proposal.
          return this.generateSignedUrl(filePath);
        }),
      );

      return urls;
    } catch (err) {
      if (err instanceof InternalServerErrorException) throw err;
      throw new InternalServerErrorException(
        'Error al subir las imágenes de referencia',
      );
    }
  }

  /**
   * Returns a long-lived signed URL (10 years) for the PDF of a design proposal.
   * Used by the admin dashboard to access PDFs from the private budgets bucket.
   * @param proposalId - UUID of the design_proposal row
   */
  async getAdminPdfSignedUrl(proposalId: string): Promise<string> {
    const client = this.supabaseService.getAdminClient();

    const { data: proposal, error } = await client
      .from('design_proposals')
      .select('admin_pdf_url, budget_url')
      .eq('id', proposalId)
      .single();

    if (error || !proposal) {
      throw new NotFoundException(`Presupuesto ${proposalId} no encontrado`);
    }

    const filePath = proposal.admin_pdf_url ?? proposal.budget_url;

    if (!filePath) {
      throw new NotFoundException(
        `El presupuesto ${proposalId} no tiene PDF asociado`,
      );
    }

    // 10 years in seconds — effectively permanent for admin access
    const TEN_YEARS_SECONDS = 315_360_000;
    return this.generateSignedUrl(filePath, TEN_YEARS_SECONDS);
  }

  /**
   * Generates a signed URL for a file in the private budgets bucket.
   * @param filePath - Storage path (e.g. 'budget-pdfs/admin/xxx.pdf')
   * @param expiresIn - Expiry in seconds (default: 7 days = 604800)
   */
  private async generateSignedUrl(
    filePath: string,
    expiresIn = 604800,
  ): Promise<string> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client.storage
      .from('budgets')
      .createSignedUrl(filePath, expiresIn);
    if (error || !data?.signedUrl) {
      this.logger.error(
        `Failed to generate signed URL for ${filePath}: ${error?.message}`,
      );
      throw new InternalServerErrorException('Error al generar URL del PDF');
    }
    return data.signedUrl;
  }
}
