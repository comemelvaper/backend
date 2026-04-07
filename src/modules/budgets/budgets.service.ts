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
import { FinalizeBudgetDto } from './dto/finalize-budget.dto';
import { UpdateBudgetDto } from './dto/update-budget.dto';
import { RequestGuestBudgetDto } from './dto/request-guest-budget.dto';
import {
  sanitizeBudget,
  sanitizeBudgets,
  SanitizedBudget,
} from '../../common/utils/sanitize-response';
import { DbDesignProposal } from '../../common/interfaces/database.interfaces';
import { PdfService } from '../pdf/pdf.service';
import { jsPDF } from 'jspdf';

interface BudgetFinalizeResponse {
  message: string;
  url: string;
}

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
    const doc = new jsPDF();

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.text('martaDesigns - Presupuesto', 20, 30);

    doc.setFontSize(12);
    doc.setFont('helvetica', 'normal');
    doc.text(`Cliente: ${proposal.profiles?.full_name || 'Cliente'}`, 20, 50);
    doc.text(`Email: ${proposal.profiles?.email || 'N/A'}`, 20, 60);
    doc.text(`Proyecto: ${proposal.title}`, 20, 70);

    doc.setFont('helvetica', 'bold');
    doc.text('Descripción:', 20, 90);
    doc.setFont('helvetica', 'normal');
    const splitDesc = doc.splitTextToSize(proposal.description, 170);
    doc.text(splitDesc, 20, 100);

    let currentY = 110 + splitDesc.length * 7;

    if (details.adminNotes) {
      doc.setFont('helvetica', 'bold');
      doc.text('Notas del Administrador:', 20, currentY);
      doc.setFont('helvetica', 'normal');
      currentY += 10;
      const splitNotes = doc.splitTextToSize(details.adminNotes, 170);
      doc.text(splitNotes, 20, currentY);
      currentY += splitNotes.length * 7 + 5;
    }

    if (details.items && details.items.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.text('Productos Incluidos:', 20, currentY);
      doc.setFont('helvetica', 'normal');
      currentY += 10;
      details.items.forEach((item) => {
        doc.text(
          `- ${item.quantity}x ${item.name} (${item.unitPrice} EUR/u)`,
          25,
          currentY,
        );
        currentY += 8;
      });
      currentY += 10;
    }

    const finalPrice = details.finalPrice || proposal.final_price || 0;

    if (details.discount && details.discount > 0) {
      doc.setFontSize(12);
      doc.setFont('helvetica', 'normal');
      doc.text(`Descuento aplicado: -${details.discount}%`, 20, currentY);
      currentY += 10;
    }

    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(`Precio Final: ${finalPrice.toFixed(2)} EUR`, 20, currentY + 10);

    const pdfArrayBuffer = doc.output('arraybuffer');
    const buffer = new Uint8Array(pdfArrayBuffer);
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

  async finalizeBudget(
    proposalId: string,
    dto: FinalizeBudgetDto & { budgetUrl?: string },
  ): Promise<BudgetFinalizeResponse> {
    const client = this.supabaseService.getAdminClient();

    const { data: proposal, error: dbError } = await client
      .from('design_proposals')
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, guest_email, guest_name, created_at, updated_at, profiles(email, full_name)',
      )
      .eq('id', proposalId)
      .single();

    if (dbError || !proposal) {
      if (dbError)
        this.logger.error(`Error fetching budget: ${dbError.message}`);
      throw new NotFoundException('No se encontró el presupuesto solicitado');
    }
    const typedProposal = proposal as unknown as ProposalWithProfile;

    // signedUrl is used for the notification email; storagePath is persisted in DB
    let signedUrl: string | undefined = dto.budgetUrl;
    let storagePath: string | undefined = dto.budgetUrl;
    let pdfBuffer: Uint8Array | undefined;

    if (!signedUrl) {
      const pdfResult = await this.generateBudgetPdf(typedProposal, dto);
      signedUrl = pdfResult.url;
      storagePath = pdfResult.path;
      pdfBuffer = pdfResult.buffer;
    }

    const { error: updateError } = await client
      .from('design_proposals')
      .update({
        // Store storage path in DB, not the signed URL
        budget_url: storagePath,
        admin_pdf_url: storagePath,
        client_pdf_url: storagePath,
        status: 'reviewing',
        final_price: dto.finalPrice,
        proposed_details: dto,
      })
      .eq('id', proposalId);

    if (updateError) {
      this.logger.error(`Error finalizing budget: ${updateError.message}`);
      throw new InternalServerErrorException(
        'No se pudo finalizar el presupuesto. Intentá de nuevo.',
      );
    }

    const email =
      typedProposal.profiles?.email || typedProposal.guest_email || '';
    const name =
      typedProposal.profiles?.full_name ||
      typedProposal.guest_name ||
      'Cliente';

    const backendUrl =
      process.env['BACKEND_URL'] ??
      'https://web-production-fdeae.up.railway.app';
    const acceptToken = this.generateBudgetToken(proposalId, 'accept');
    const rejectToken = this.generateBudgetToken(proposalId, 'reject');
    const acceptUrl = `${backendUrl}/budgets/${proposalId}/respond?action=accept&token=${acceptToken}`;
    const rejectUrl = `${backendUrl}/budgets/${proposalId}/respond?action=reject&token=${rejectToken}`;

    this.notificationsService
      .sendBudgetFinalized(
        email,
        name,
        typedProposal.title,
        signedUrl || '',
        pdfBuffer,
        acceptUrl,
        rejectUrl,
      )
      .catch((err: Error) =>
        this.logger.error(`Fallo al notificar cliente: ${err.message}`),
      );

    this.notificationsService
      .sendAdminNotification(
        `Presupuesto enviado correctamente a ${name} (${email}) para el proyecto "${typedProposal.title}". Precio: ${dto.finalPrice} EUR.`,
      )
      .catch((err: Error) =>
        this.logger.error(`Fallo al notificar admin: ${err.message}`),
      );

    await this.auditService.log(
      null,
      'budget_finalized',
      'design_proposals',
      proposalId,
      undefined,
      { budget_path: storagePath, price: dto.finalPrice },
    );

    return {
      message: 'Presupuesto finalizado y cliente notificado',
      url: signedUrl || '',
    };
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

  async findAllPaginated(
    pagination: PaginationDto,
  ): Promise<PaginatedResponse<SanitizedBudget>> {
    const client = this.supabaseService.getAdminClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { count } = await client
      .from('design_proposals')
      .select('id', { count: 'exact', head: true });

    const { data, error } = await client
      .from('design_proposals')
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, phone, guest_email, guest_name, created_at, updated_at, profiles(full_name, email)',
      )
      .order(pagination.sortBy ?? 'created_at', {
        ascending: pagination.sortOrder === 'asc',
      })
      .range(from, to);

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
   * Admin responds to a budget request with itemized pricing.
   * Generates branded PDF, uploads to storage, notifies client.
   */
  async adminRespondToBudget(
    proposalId: string,
    body: {
      items: { name: string; quantity: number; unitPrice: number }[];
      notes?: string;
      totalPrice: number;
      discount?: number;
    },
  ): Promise<{ message: string; pdfUrl: string }> {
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
    const clientEmail =
      typedProposal.profiles?.email || typedProposal.guest_email || '';
    const clientName =
      typedProposal.profiles?.full_name ||
      typedProposal.guest_name ||
      'Cliente';

    // Generate branded budget response PDF
    const pdfBuffer = await this.pdfService.generateBudgetResponsePdf({
      clientName,
      clientEmail: clientEmail || undefined,
      clientPhone:
        (typedProposal as unknown as { phone?: string }).phone ?? undefined,
      referenceNumber: proposalId.slice(0, 8).toUpperCase(),
      items: body.items.map((i) => ({
        name: i.name,
        qty: i.quantity,
        unitPrice: i.unitPrice,
      })),
      discount: body.discount,
      totalPrice: body.totalPrice,
      adminNotes: body.notes,
      date: new Date().toLocaleDateString('es-ES'),
    });

    // Upload to storage
    const filePath = `budget-pdfs/admin/${proposalId}.pdf`;
    const { error: uploadError } = await client.storage
      .from('budgets')
      .upload(filePath, pdfBuffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadError) {
      this.logger.error(`PDF upload error: ${uploadError.message}`);
      throw new InternalServerErrorException(
        'Error al subir el archivo PDF. Intentá de nuevo.',
      );
    }

    const pdfUrl = await this.generateSignedUrl(filePath);

    // Update proposal in DB — store the storage path, not the signed URL
    const { error: updateError } = await client
      .from('design_proposals')
      .update({
        admin_pdf_url: filePath,
        admin_notes: body.notes ?? null,
        final_price: body.totalPrice,
        status: 'prepared',
        proposed_details: {
          items: body.items,
          discount: body.discount,
          totalPrice: body.totalPrice,
        },
      })
      .eq('id', proposalId);

    if (updateError) {
      this.logger.error(
        `Error updating proposal after admin response: ${updateError.message}`,
      );
      throw new InternalServerErrorException(
        'No se pudo guardar la respuesta del presupuesto. Intentá de nuevo.',
      );
    }

    // Generate budget token URLs for accept/reject
    const backendUrl =
      process.env['BACKEND_URL'] ??
      'https://web-production-fdeae.up.railway.app';
    const frontendUrl =
      process.env['FRONTEND_URL'] ?? 'https://martasubliarte.com';
    const acceptToken = this.generateBudgetToken(proposalId, 'accept');
    const rejectToken = this.generateBudgetToken(proposalId, 'reject');
    const acceptUrl = `${backendUrl}/budgets/${proposalId}/respond?action=accept&token=${acceptToken}`;
    const rejectUrl = `${backendUrl}/budgets/${proposalId}/respond?action=reject&token=${rejectToken}`;
    const profileLink = `${frontendUrl}/profile?tab=budgets&id=${proposalId}`;

    // Send email to client with PDF attached
    this.notificationsService
      .sendBudgetFinalized(
        clientEmail,
        clientName,
        typedProposal.title,
        profileLink,
        pdfBuffer,
        acceptUrl,
        rejectUrl,
      )
      .catch((err: Error) =>
        this.logger.error(`Error notifying client: ${err.message}`),
      );

    await this.auditService.log(
      null,
      'budget_admin_response',
      'design_proposals',
      proposalId,
      undefined,
      { price: body.totalPrice, items: body.items.length },
    );

    this.logger.log(
      `Admin responded to budget: ref=${proposalId.slice(0, 8).toUpperCase()}, client="${clientName}", price=${body.totalPrice} EUR`,
    );

    return { message: 'Presupuesto enviado al cliente', pdfUrl };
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
