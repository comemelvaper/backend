import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { BudgetsRepository } from './repositories/budgets.repository';
import {
  BudgetEmailLogRepository,
  BudgetEmailLogEntry,
} from './repositories/budget-email-log.repository';
import { BudgetsTokenService } from './services/budgets-token.service';
import { BudgetResponseTokenService } from './services/budget-response-token.service';
import { BudgetsStripeService } from './services/budgets-stripe.service';
import { BudgetsStorageService } from './services/budgets-storage.service';
import { BudgetStateService, BudgetStatus } from './services/budget-state.service';
import { NotificationsService } from '../notifications/notifications.service';
import { budgetReadySubject } from '../notifications/email-templates';
import { AuditService } from '../../common/services/audit.service';
import { DbDesignProposal } from '../../common/interfaces/database.interfaces';
import type { PaginationDto, PaginatedResponse } from '../../common/dto/pagination.dto';
import { UpdateBudgetDto } from './dto/update-budget.dto';
import { RequestGuestBudgetDto } from './dto/request-guest-budget.dto';
import { AdminUploadPdfDto } from './dto/admin-upload-pdf.dto';
import { SendFinalPdfDto } from './dto/send-final-pdf.dto';
import { PdfService } from '../pdf/pdf.service';
import {
  sanitizeBudget,
  sanitizeBudgets,
  SanitizedBudget,
} from '../../common/utils/sanitize-response';

@Injectable()
export class BudgetsService {
  constructor(
    @InjectPinoLogger(BudgetsService.name)
    private readonly logger: PinoLogger,
    private readonly repository: BudgetsRepository,
    private readonly emailLogRepository: BudgetEmailLogRepository,
    private readonly tokenService: BudgetsTokenService,
    private readonly responseTokenService: BudgetResponseTokenService,
    private readonly stripeService: BudgetsStripeService,
    private readonly storageService: BudgetsStorageService,
    private readonly stateService: BudgetStateService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
    private readonly pdfService: PdfService,
    private readonly configService: ConfigService,
    private readonly supabaseService: SupabaseService,
  ) {}

  /**
   * Helper centralizado para leer la URL del frontend.
   * Preferencia: FRONTEND_PUBLIC_URL → FRONTEND_URL → default production.
   */
  private getFrontendUrl(): string {
    return (
      this.configService.get<string>('FRONTEND_PUBLIC_URL') ??
      this.configService.get<string>('FRONTEND_URL') ??
      'https://martasubliarte.com'
    );
  }

  /**
   * Transición admin explícita del presupuesto. Usa `BudgetStateService` para
   * validar la transición permitida + disparar emails + audit + tokens.
   *
   * Endpoint: POST /budgets/:id/transition
   */
  async transitionAdmin(
    id: string,
    to: BudgetStatus,
    metadata?: Record<string, unknown>,
  ): Promise<{ id: string; status: BudgetStatus; respondUrl?: string }> {
    const result = await this.stateService.transition(id, to, {
      actor: 'admin',
      metadata,
    });
    return {
      id: result.budget.id,
      status: result.budget.status as BudgetStatus,
      ...(result.respondUrl ? { respondUrl: result.respondUrl } : {}),
    };
  }

  /**
   * Cliente responde al presupuesto con token firmado persistido en DB.
   * Solo se puede transitar desde `prepared` a `accepted` o `rejected`.
   *
   * Atomicidad (W3): el token se consume en una sola UPDATE que cambia status
   * y setea `accept_token_used_at`. Si dos requests corren a la vez solo una
   * gana; la otra falla con BadRequest. Ya no se llama a `invalidateToken`
   * por separado porque la atomicidad es del consumo.
   *
   * Side effects (emails + audit) se disparan tras el consumo exitoso vía
   * `stateService.dispatchEmails()`, que es idempotente.
   *
   * Endpoint: POST /budgets/respond (público)
   */
  async respondWithToken(
    token: string,
    action: 'accept' | 'reject',
  ): Promise<{ success: true; status: 'accepted' | 'rejected' }> {
    const targetStatus: BudgetStatus = action === 'accept' ? 'accepted' : 'rejected';

    // Atomic consume — lanza BadRequest si el token no es válido/consumible.
    const updated = await this.responseTokenService.validateAndConsumeToken(token, targetStatus);

    // Side effects post-consumo (idempotentes): emails + audit. Si cualquiera
    // falla no se desmarca el consumo (ya persistido) — el log del email
    // queda en `budget_email_log` para reintento manual.
    await this.stateService.dispatchEmailsForClientResponse(updated.id, targetStatus, {
      via: 'public-token',
    });

    return { success: true, status: targetStatus };
  }

  /**
   * Valida el token + devuelve datos del presupuesto para que el frontend los
   * muestre antes de que el cliente elija accept/reject.
   *
   * Endpoint: GET /budgets/respond/validate?token=XXX (público)
   */
  async validateResponseToken(token: string): Promise<
    | {
        valid: true;
        budget: {
          id: string;
          clientName: string;
          title: string;
          finalPrice: number | null;
          status: BudgetStatus;
          pdfUrl: string | null;
        };
      }
    | { valid: false; reason: 'expired' | 'used' | 'invalid' }
  > {
    const result = await this.responseTokenService.validateToken(token);
    if (!result.valid || !result.budgetId) {
      return { valid: false, reason: result.reason ?? 'invalid' };
    }

    const proposal = await this.repository.findByIdWithProfile(result.budgetId);
    let pdfUrl: string | null = null;
    const filePath = proposal.admin_pdf_url ?? proposal.budget_url;
    if (filePath) {
      try {
        pdfUrl = await this.storageService.getAdminPdfSignedUrl(filePath);
      } catch (err) {
        this.logger.warn(
          `validateResponseToken: no se pudo generar signed URL para ${filePath}: ${err instanceof Error ? err.message : err}`,
        );
      }
    }

    return {
      valid: true,
      budget: {
        id: proposal.id,
        clientName: proposal.profiles?.full_name ?? proposal.guest_name ?? 'Cliente',
        title: proposal.title,
        finalPrice: proposal.final_price,
        status: proposal.status as BudgetStatus,
        pdfUrl,
      },
    };
  }

  /**
   * Envía el presupuesto finalizado al cliente y registra el resultado
   * en `budget_email_log` (success o failure). Es el único punto de entrada
   * que debería usar el servicio para notificar al cliente, porque garantiza
   * el log histórico.
   */
  private async sendBudgetFinalizedAndLog(
    budgetId: string,
    email: string,
    name: string,
    title: string,
    pdfUrl: string,
    pdfBuffer?: Uint8Array,
  ): Promise<void> {
    if (!email) {
      this.logger.warn(
        `sendBudgetFinalizedAndLog: email vacío para presupuesto ${budgetId}, se omite envío`,
      );
      return;
    }
    const subject = budgetReadySubject(title);
    try {
      await this.notificationsService.sendBudgetFinalized(email, name, title, pdfUrl, pdfBuffer);
      await this.emailLogRepository.create({
        budget_id: budgetId,
        to_email: email,
        subject,
        status: 'sent',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Fallo al notificar cliente: ${message}`);
      await this.emailLogRepository.create({
        budget_id: budgetId,
        to_email: email,
        subject,
        status: 'failed',
        error_message: message,
      });
    }
  }

  async getEmailHistory(budgetId: string): Promise<BudgetEmailLogEntry[]> {
    return this.emailLogRepository.findByBudgetId(budgetId);
  }

  async respondToBudget(proposalId: string, action: string, token: string): Promise<string | null> {
    if (!this.tokenService.validateBudgetToken(proposalId, action, token)) {
      throw new BadRequestException('El enlace de respuesta es inválido o ya fue utilizado.');
    }

    const newStatus = action === 'accept' ? 'accepted' : 'rejected';
    const proposal = await this.repository.findByIdWithProfile(proposalId);

    if (proposal.status === newStatus) {
      this.logger.info(`Budget ${proposalId} already in status ${newStatus}, skipping`);
      return null;
    }

    await this.repository.updateStatus(proposalId, newStatus);

    const clientName = proposal.profiles?.full_name || proposal.guest_name || 'Cliente';
    const clientEmail = proposal.profiles?.email || proposal.guest_email || '';
    const budgetRef = proposalId.slice(0, 8).toUpperCase();

    if (clientEmail) {
      const notifyFn =
        action === 'accept'
          ? this.notificationsService.sendBudgetAccepted.bind(this.notificationsService)
          : this.notificationsService.sendBudgetRejected.bind(this.notificationsService);
      notifyFn(clientEmail, clientName, budgetRef).catch(() => {});
    }

    this.notificationsService
      .sendAdminNotification(
        `${clientName} ${action === 'accept' ? 'ACEPTÓ' : 'RECHAZÓ'} el presupuesto #${budgetRef}.`,
      )
      .catch(() => {});

    if (action === 'accept' && proposal.final_price) {
      return this.stripeService.createCheckoutSession(
        proposalId,
        budgetRef,
        proposal.title,
        proposal.final_price,
        clientEmail,
      );
    }
    return null;
  }

  async updateBudgetAdmin(id: string, dto: UpdateBudgetDto): Promise<SanitizedBudget> {
    const proposal = await this.repository.findByIdWithProfile(id);

    const updateData: Partial<DbDesignProposal> = {};

    // Mapeo explícito y seguro de campos (Snake Case)
    if (dto.finalPrice !== undefined) updateData.final_price = dto.finalPrice;
    if (dto.status !== undefined) updateData.status = dto.status;

    // Unificación de admin_notes (soporta ambos formatos camel/snake del DTO)
    const adminNotes = dto.admin_notes ?? dto.adminNotes;
    if (adminNotes !== undefined) updateData.admin_notes = adminNotes;

    if (dto.guest_name !== undefined) updateData.guest_name = dto.guest_name;
    if (dto.guest_email !== undefined) updateData.guest_email = dto.guest_email;
    if (dto.phone !== undefined) updateData.phone = dto.phone;
    if (dto.images_urls !== undefined) updateData.images_urls = dto.images_urls;

    const currentDetails = (proposal.proposed_details as Record<string, unknown>) || {};

    // Si viene proposed_details explícito (del generador), mergeamos.
    // De lo contrario, usamos el DTO como bolsa de detalles pero limpiamos campos de control.
    if (dto.proposed_details) {
      updateData.proposed_details = { ...currentDetails, ...dto.proposed_details };
    } else {
      const {
        finalPrice: _1,
        adminNotes: _2,
        admin_notes: _3,
        status: _4,
        proposed_details: _5,
        sendToClient: _6,
        ...remainingDto
      } = dto;

      if (Object.keys(remainingDto).length > 0) {
        updateData.proposed_details = { ...currentDetails, ...remainingDto };
      }
    }

    const shouldRegeneratePdf =
      dto.finalPrice !== undefined ||
      dto.adminNotes !== undefined ||
      dto.admin_notes !== undefined ||
      dto.items !== undefined ||
      !!dto.proposed_details;

    let signedUrl = proposal.budget_url ?? undefined;
    let pdfBuffer: Uint8Array | undefined;

    if (shouldRegeneratePdf) {
      const pdfResult = await this.storageService.generateBudgetPdf(proposal, {
        ...updateData.proposed_details,
      });
      signedUrl = pdfResult.url;
      pdfBuffer = pdfResult.buffer;
      updateData.budget_url = pdfResult.path;
      updateData.admin_pdf_url = pdfResult.path;
      updateData.client_pdf_url = pdfResult.path;
    }

    const updated = await this.repository.updateBudget(id, updateData);

    if (dto.sendToClient === true) {
      const email = proposal.profiles?.email || proposal.guest_email || '';
      const name = proposal.profiles?.full_name || proposal.guest_name || 'Cliente';
      await this.sendBudgetFinalizedAndLog(
        id,
        email,
        name,
        proposal.title,
        signedUrl || '',
        pdfBuffer,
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
    return sanitizeBudget(updated);
  }

  async createAdminProposal(
    email: string,
    title: string,
    description: string,
    phone: string,
  ): Promise<SanitizedBudget> {
    const userId = await this.repository.getUserIdByEmail(email);

    const data = await this.repository.createProposal({
      user_id: userId || null,
      guest_email: userId ? null : email,
      guest_name: userId ? null : 'Cliente (Invitado)',
      phone,
      title,
      description,
      status: 'requested',
      type: userId ? 'register' : 'guest',
    });
    return sanitizeBudget(data);
  }

  async updateBudgetStatus(
    proposalId: string,
    userId: string,
    status: 'accepted' | 'rejected',
  ): Promise<{ message: string; clientSecret?: string | null; amount?: number }> {
    const proposal = await this.repository.findByIdWithProfile(proposalId, userId);
    await this.repository.updateStatus(proposalId, status);

    const clientEmail = proposal.profiles?.email || proposal.guest_email || '';
    const clientName = proposal.profiles?.full_name || proposal.guest_name || 'Cliente';
    const budgetRef = proposalId.slice(0, 8).toUpperCase();

    if (status === 'accepted') {
      this.notificationsService
        .sendBudgetAccepted(clientEmail, clientName, budgetRef)
        .catch(() => {});
    } else {
      this.notificationsService
        .sendBudgetRejected(clientEmail, clientName, budgetRef)
        .catch(() => {});
    }

    await this.notificationsService
      .sendAdminNotification(
        `El cliente ${clientName} ha ${status === 'accepted' ? 'ACEPTADO' : 'RECHAZADO'} el presupuesto para: ${proposal.title}`,
      )
      .catch(() => {});
    await this.auditService.log(userId, `budget_${status}`, 'design_proposals', proposalId);

    if (status === 'accepted' && proposal.final_price) {
      const intent = await this.stripeService.createPaymentIntent(
        proposalId,
        proposal.final_price,
        clientEmail,
        clientName,
      );
      if (intent) {
        await this.repository.updatePaymentIntent(proposalId, intent.id);
        return {
          message: '¡Presupuesto aceptado! Completá el pago para comenzar.',
          clientSecret: intent.client_secret,
          amount: proposal.final_price,
        };
      }
    }

    const statusMessages: Record<string, string> = {
      accepted: '¡Presupuesto aceptado! Marta se pondrá en contacto con vos pronto.',
      rejected: 'Presupuesto rechazado. Estamos disponibles para cualquier consulta.',
    };
    return { message: statusMessages[status] ?? `Estado actualizado a ${status}` };
  }

  async deleteBudget(id: string): Promise<void> {
    await this.repository.deleteBudget(id);
  }

  async findAllPaginated(
    pagination: PaginationDto & { status?: string; search?: string },
  ): Promise<PaginatedResponse<SanitizedBudget>> {
    // NOTA: Se usa supabaseService directamente porque el repositorio aún no tiene
    // paginado complejo interno. Pendiente: migrar esta lógica al repositorio.
    const client = this.supabaseService.getAdminClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let countQuery = client.from('design_proposals').select('id', { count: 'exact', head: true });
    if (pagination.status) countQuery = countQuery.eq('status', pagination.status);
    if (pagination.search)
      countQuery = countQuery.or(
        `guest_name.ilike.%${pagination.search}%,guest_email.ilike.%${pagination.search}%,title.ilike.%${pagination.search}%`,
      );

    const { count } = await countQuery;
    let dataQuery = client
      .from('design_proposals')
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, phone, guest_email, guest_name, images_urls, type, created_at, updated_at, profiles(full_name, email)',
      )
      .order(pagination.sortBy ?? 'created_at', { ascending: pagination.sortOrder === 'asc' })
      .range(from, to);

    if (pagination.status) dataQuery = dataQuery.eq('status', pagination.status);
    if (pagination.search)
      dataQuery = dataQuery.or(
        `guest_name.ilike.%${pagination.search}%,guest_email.ilike.%${pagination.search}%,title.ilike.%${pagination.search}%`,
      );

    const { data } = await dataQuery;
    const total = count ?? 0;
    const rows = (data ?? []) as (DbDesignProposal & {
      profiles?:
        | { full_name: string | null; email: string }[]
        | { full_name: string | null; email: string };
    })[];
    return {
      data: sanitizeBudgets(rows),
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
    const proposedDetails: Record<string, unknown> = {};
    if (designPreferences) proposedDetails['designPreferences'] = designPreferences;
    if (designPreference) proposedDetails['designPreference'] = designPreference;
    if (eventDate) proposedDetails['eventDate'] = eventDate;

    const data = await this.repository.createProposal({
      user_id: userId,
      title,
      description,
      status: 'requested',
      ...(productId && { product_id: productId }),
      ...(designFileUrl && { design_file_url: designFileUrl }),
      ...(phone && { phone }),
      ...(imagesUrls && { images_urls: imagesUrls }),
      ...(Object.keys(proposedDetails).length && { proposed_details: proposedDetails }),
      type: 'register',
    });

    const proposal = await this.repository.findByIdWithProfile(data.id);
    const clientEmail = proposal.profiles?.email || '';
    const clientName = proposal.profiles?.full_name || 'Cliente';
    const budgetRef = data.id.slice(0, 8).toUpperCase();

    setImmediate(() => {
      this.storageService
        .generateRequestPdfBuffer(proposal)
        .then((pdfBuffer) => {
          if (!pdfBuffer) {
            // Sin PDF: notificamos de todas formas.
            if (clientEmail) {
              this.notificationsService
                .sendBudgetCreatedClient(clientEmail, clientName, title, budgetRef)
                .catch(() => {});
            }
            this.notificationsService
              .sendBudgetCreatedAdmin(clientName, clientEmail, title, budgetRef, phone)
              .catch(() => {});
            return;
          }
          this.storageService.uploadRequestPdf(proposal.id, pdfBuffer).then(({ signedUrl }) => {
            this.repository.updatePdfUrl(proposal.id, signedUrl);
            if (clientEmail) {
              this.notificationsService
                .sendBudgetCreatedClient(
                  clientEmail,
                  clientName,
                  title,
                  budgetRef,
                  new Uint8Array(pdfBuffer),
                )
                .catch(() => {});
            }
            this.notificationsService
              .sendBudgetCreatedAdmin(clientName, clientEmail, title, budgetRef, phone)
              .catch(() => {});
          });
        })
        .catch((err) => this.logger.error(`PDF generation failed: ${err}`));
    });

    return sanitizeBudget(data);
  }

  async createGuestProposal(dto: RequestGuestBudgetDto): Promise<SanitizedBudget> {
    const data = await this.repository.createProposal({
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
      type: 'guest',
    });

    const proposal = await this.repository.findByIdWithProfile(data.id);
    const budgetRef = data.id.slice(0, 8).toUpperCase();
    setImmediate(() => {
      this.storageService
        .generateRequestPdfBuffer(proposal)
        .then((pdfBuffer) => {
          if (!pdfBuffer) {
            this.notificationsService
              .sendBudgetCreatedClient(dto.guestEmail, dto.guestName, dto.title, budgetRef)
              .catch(() => {});
            this.notificationsService
              .sendBudgetCreatedAdmin(
                dto.guestName,
                dto.guestEmail,
                dto.title,
                budgetRef,
                dto.phone ?? null,
              )
              .catch(() => {});
            return;
          }
          this.storageService.uploadRequestPdf(proposal.id, pdfBuffer).then(({ signedUrl }) => {
            this.repository.updatePdfUrl(proposal.id, signedUrl);
            this.notificationsService
              .sendBudgetCreatedClient(
                dto.guestEmail,
                dto.guestName,
                dto.title,
                budgetRef,
                new Uint8Array(pdfBuffer),
              )
              .catch(() => {});
            this.notificationsService
              .sendBudgetCreatedAdmin(
                dto.guestName,
                dto.guestEmail,
                dto.title,
                budgetRef,
                dto.phone ?? null,
              )
              .catch(() => {});
          });
        })
        .catch((err) => this.logger.error(`Guest PDF generation failed: ${err}`));
    });

    await this.auditService.log(null, 'guest_proposal_created', 'design_proposals', data.id);
    return sanitizeBudget(data);
  }

  /**
   * Genera el PDF del presupuesto final en el backend (Puppeteer), lo sube al
   * bucket `budgets`, lo adjunta al email al cliente y registra la entrega.
   *
   * Reemplaza el flow viejo basado en FormData + blob desde el frontend. El
   * endpoint legacy `adminUploadPdf` queda intacto para backward compat.
   */
  async sendFinalPdf(
    proposalId: string,
    dto: SendFinalPdfDto,
  ): Promise<{ id: string; admin_pdf_url: string; signed_url: string }> {
    const proposal = await this.repository.findByIdWithProfile(proposalId);

    const pdfBuffer = await this.pdfService.generateBudgetPreviewPdf({
      clientName: dto.clientName,
      createdAtISO: new Date().toISOString(),
      items: dto.proposedDetails.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productName: item.productName,
        units: item.units,
        // Al generar el PDF, usamos pvpUnidadBase si existe (es el campo canónico de costos),
        // o caemos a pvp (el campo simplificado del DTO).
        pvp: item.pvpUnidadBase ?? item.pvp,
      })),
      pvpDiseno: dto.proposedDetails.pvpDiseno,
      pvpManoObra: dto.proposedDetails.pvpManoObra,
      discountPercent: dto.proposedDetails.discountPercent,
      pvpBruto: dto.proposedDetails.pvpBruto,
      pvpConDescuento: dto.proposedDetails.pvpConDescuento,
      adminNotes: dto.adminNotes ?? '',
    });

    const { filePath, signedUrl } = await this.storageService.uploadFinalBudgetPdf(
      proposalId,
      pdfBuffer,
    );

    const currentDetails = (proposal.proposed_details as Record<string, unknown>) ?? {};
    const mergedDetails: Record<string, unknown> = {
      ...currentDetails,
      // IMPORTANTE: Guardamos los items tal cual vienen en el DTO para NO perder
      // la metadata técnica (pvpFolios, pvpMaterials, etc) que necesita el front de presupuestos.
      items: dto.proposedDetails.items,
      discountPercent: dto.proposedDetails.discountPercent,
      pvpDiseno: dto.proposedDetails.pvpDiseno,
      pvpManoObra: dto.proposedDetails.pvpManoObra,
      pvpBruto: dto.proposedDetails.pvpBruto,
      pvpConDescuento: dto.proposedDetails.pvpConDescuento,
    };

    const updateData: Partial<DbDesignProposal> = {
      final_price: dto.finalPrice,
      status: 'prepared',
      admin_pdf_url: filePath,
      budget_url: filePath,
      client_pdf_url: filePath,
      proposed_details: mergedDetails,
    };
    if (dto.adminNotes !== undefined) updateData.admin_notes = dto.adminNotes;

    // Para guests, sincronizamos los datos de contacto con el DTO (el front
    // puede haberlos editado en el formulario antes de enviar).
    if (!proposal.user_id) {
      updateData.guest_email = dto.clientEmail;
      updateData.guest_name = dto.clientName;
    }
    if (dto.clientPhone !== undefined) updateData.phone = dto.clientPhone;

    await this.repository.updateBudget(proposalId, updateData);

    const frontendUrl = this.getFrontendUrl();
    // Fire-and-forget: el log se persiste en emailLogRepository; no bloqueamos
    // la respuesta HTTP por el envío del email. El `.catch()` es obligatorio
    // porque sin él una excepción asíncrona se transformaría en
    // UnhandledPromiseRejection — invisible en producción. Ver I5.
    void this.sendBudgetFinalizedAndLog(
      proposalId,
      dto.clientEmail,
      dto.clientName,
      proposal.title,
      `${frontendUrl}/profile`,
      new Uint8Array(pdfBuffer),
    ).catch((error: unknown) =>
      this.logger.error(
        `sendBudgetFinalizedAndLog fire-and-forget failed (budget=${proposalId}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      ),
    );

    await this.auditService.log(
      null,
      'budget_final_pdf_sent',
      'design_proposals',
      proposalId,
      undefined,
      { price: dto.finalPrice, path: filePath },
    );

    return { id: proposalId, admin_pdf_url: filePath, signed_url: signedUrl };
  }

  async adminUploadPdf(
    proposalId: string,
    file: Express.Multer.File,
    dto: AdminUploadPdfDto,
  ): Promise<{ id: string; status: string; admin_pdf_url: string; signed_url: string }> {
    const proposal = await this.repository.findByIdWithProfile(proposalId);

    const finalPrice = Number(dto.finalPrice);
    if (Number.isNaN(finalPrice))
      throw new BadRequestException('finalPrice debe ser un número válido');

    let parsedDetails: Record<string, unknown> | undefined;
    if (dto.proposedDetails) {
      try {
        parsedDetails = JSON.parse(dto.proposedDetails) as Record<string, unknown>;
      } catch {
        throw new BadRequestException('proposedDetails debe ser un JSON válido');
      }
    }

    const { filePath, signedUrl } = await this.storageService.uploadAdminPdf(
      proposalId,
      file.buffer,
    );

    const currentDetails = (proposal.proposed_details as Record<string, unknown> | null) ?? {};
    const mergedDetails = { ...currentDetails, ...(parsedDetails ?? {}) };

    const updateData: Partial<DbDesignProposal> = {
      admin_pdf_url: filePath,
      final_price: finalPrice,
      status: 'prepared',
      proposed_details: mergedDetails,
    };
    if (dto.adminNotes !== undefined) updateData.admin_notes = dto.adminNotes;

    if (!proposal.user_id) {
      if (dto.clientEmail !== undefined) updateData.guest_email = dto.clientEmail;
      if (dto.clientName !== undefined) updateData.guest_name = dto.clientName;
    }
    if (dto.clientPhone !== undefined) updateData.phone = dto.clientPhone;

    await this.repository.updateBudget(proposalId, updateData);

    const clientEmail = dto.clientEmail || proposal.profiles?.email || proposal.guest_email || '';
    const clientName =
      dto.clientName || proposal.profiles?.full_name || proposal.guest_name || 'Cliente';

    if (clientEmail) {
      const frontendUrl = this.getFrontendUrl();
      // Fire-and-forget: el log se persiste en emailLogRepository; no bloqueamos
      // la respuesta HTTP por el envío del email. El `.catch()` es obligatorio
      // para no dejar una UnhandledPromiseRejection silenciosa. Ver I5.
      void this.sendBudgetFinalizedAndLog(
        proposalId,
        clientEmail,
        clientName,
        proposal.title,
        `${frontendUrl}/profile`,
        new Uint8Array(file.buffer),
      ).catch((error: unknown) =>
        this.logger.error(
          `sendBudgetFinalizedAndLog fire-and-forget failed (budget=${proposalId}): ${
            error instanceof Error ? error.message : String(error)
          }`,
        ),
      );
    }

    await this.auditService.log(
      null,
      'budget_admin_pdf_uploaded',
      'design_proposals',
      proposalId,
      undefined,
      { price: finalPrice, path: filePath },
    );
    return { id: proposalId, status: 'prepared', admin_pdf_url: filePath, signed_url: signedUrl };
  }

  async requestRevision(
    proposalId: string,
    userId: string,
    reason?: string,
  ): Promise<{ id: string; status: string }> {
    const proposal = await this.repository.findByIdWithProfile(proposalId);
    if (!proposal.user_id)
      throw new ForbiddenException('Los presupuestos de invitado no pueden solicitar revisiones');
    if (proposal.user_id !== userId) throw new ForbiddenException('No tienes permisos');

    const nextNotes = `${proposal.admin_notes ?? ''}\n[Client revision request ${new Date().toISOString()}]: ${reason ?? '(sin motivo)'}`;
    await this.repository.updateBudget(proposalId, { status: 'requested', admin_notes: nextNotes });

    const clientName = proposal.profiles?.full_name || proposal.guest_name || 'Cliente';
    this.notificationsService
      .sendAdminNotification(`El cliente ${clientName} solicitó revisión del presupuesto.`)
      .catch(() => {});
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
    return this.storageService.uploadQuoteImages(files);
  }

  async getAdminPdfSignedUrl(proposalId: string): Promise<string> {
    const proposal = await this.repository.findByIdWithProfile(proposalId);
    const filePath = proposal.admin_pdf_url ?? proposal.budget_url;
    if (!filePath) throw new NotFoundException(`El presupuesto no tiene PDF`);
    return this.storageService.getAdminPdfSignedUrl(filePath);
  }
}
