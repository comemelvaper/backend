import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { BudgetsRepository, ProposalWithProfile } from '../repositories/budgets.repository';
import { BudgetEmailLogRepository } from '../repositories/budget-email-log.repository';
import { BudgetResponseTokenService } from './budget-response-token.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { AuditService } from '../../../common/services/audit.service';
import { DbDesignProposal } from '../../../common/interfaces/database.interfaces';

export type BudgetStatus =
  | 'requested'
  | 'reviewing'
  | 'prepared'
  | 'accepted'
  | 'rejected'
  | 'in_progress'
  | 'completed';

export type TransitionActor = 'admin' | 'client';

/**
 * State machine del flujo de presupuestos.
 *
 * Flow natural:
 *   requested → reviewing → prepared → accepted → in_progress → completed
 *                                       └→ rejected (cliente via token)
 *
 * Matriz estricta (Opción B — SDD change `budget-state-integrity`, W6):
 *  - El cliente es la ÚNICA fuente de verdad para `prepared → accepted`. El
 *    admin no puede saltar ese paso: solo puede transitar a `rejected` desde
 *    `prepared` o reabrir mediante `reviewing` en otros estados.
 *  - Desde `accepted` el admin avanza a `in_progress` o marca `rejected` si
 *    algo se rompe post-acuerdo (ej. cliente se echa atrás).
 *  - `in_progress` avanza solo a `completed` (terminal-ish).
 *  - `rejected` puede reabrirse a `reviewing` para renegociar.
 *  - `completed` es terminal.
 */
export const ADMIN_TRANSITIONS: Record<BudgetStatus, ReadonlyArray<BudgetStatus>> = {
  requested: ['reviewing', 'rejected'],
  reviewing: ['prepared', 'rejected'],
  prepared: ['rejected'],
  accepted: ['in_progress', 'rejected'],
  in_progress: ['completed'],
  rejected: ['reviewing'],
  completed: [], // terminal
};

const CLIENT_TRANSITIONS: Record<BudgetStatus, ReadonlyArray<BudgetStatus>> = {
  requested: [],
  reviewing: [],
  prepared: ['accepted', 'rejected'],
  accepted: [],
  rejected: [],
  in_progress: [],
  completed: [],
};

export interface TransitionOptions {
  actor: TransitionActor;
  metadata?: Record<string, unknown>;
  /**
   * Cuando el admin transita a `prepared` quizás ya haya enviado PDF (flujo
   * `sendFinalPdf` / `adminUploadPdf`). En ese caso no queremos generar token
   * ni email nuevamente — lo maneja el caller. Por defecto `true`.
   */
  sendEmails?: boolean;
}

export interface TransitionResult {
  budget: DbDesignProposal;
  respondUrl?: string;
}

@Injectable()
export class BudgetStateService {
  constructor(
    @InjectPinoLogger(BudgetStateService.name)
    private readonly logger: PinoLogger,
    private readonly repository: BudgetsRepository,
    private readonly emailLogRepository: BudgetEmailLogRepository,
    private readonly tokenService: BudgetResponseTokenService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
    private readonly configService: ConfigService,
  ) {}

  private buildRespondUrl(token: string): string {
    const base =
      this.configService.get<string>('FRONTEND_PUBLIC_URL') ??
      this.configService.get<string>('FRONTEND_URL') ??
      'https://martasubliarte.com';
    return `${base.replace(/\/$/, '')}/presupuesto/responder?token=${encodeURIComponent(token)}`;
  }

  private validateTransition(from: BudgetStatus, to: BudgetStatus, actor: TransitionActor): void {
    const allowed = actor === 'admin' ? ADMIN_TRANSITIONS[from] : CLIENT_TRANSITIONS[from];
    if (!allowed || !allowed.includes(to)) {
      throw new BadRequestException(`Transición inválida: ${from} → ${to} (actor: ${actor})`);
    }
  }

  /**
   * Ejecuta una transición de estado + side-effects (emails, tokens, audit).
   * El caller se encarga de validar el actor (guards admin/público).
   */
  async transition(
    budgetId: string,
    to: BudgetStatus,
    options: TransitionOptions,
  ): Promise<TransitionResult> {
    const proposal = await this.repository.findByIdWithProfile(budgetId);
    if (!proposal) throw new NotFoundException('Presupuesto no encontrado');

    const from = proposal.status as BudgetStatus;
    const actor = options.actor;
    const sendEmails = options.sendEmails !== false;

    if (from === to) {
      this.logger.info(`Budget ${budgetId} ya está en estado ${to}, skipping transition`);
      return { budget: proposal as DbDesignProposal };
    }

    this.validateTransition(from, to, actor);

    await this.repository.updateStatus(budgetId, to);
    const updated = { ...proposal, status: to } as DbDesignProposal;

    let respondUrl: string | undefined;
    if (sendEmails) {
      respondUrl = await this.dispatchEmails(proposal, to);
    }

    await this.auditService.log(
      null,
      `budget_transition_${to}`,
      'design_proposals',
      budgetId,
      undefined,
      { from, to, actor, ...(options.metadata ?? {}) },
    );

    return { budget: updated, respondUrl };
  }

  /**
   * Dispara los emails + audit log para un presupuesto cuyo status YA fue
   * persistido por fuera (ej: consumo atómico del token del cliente en
   * `BudgetResponseTokenService.validateAndConsumeToken`). NO persiste status,
   * solo side effects.
   *
   * Uso: flujo del cliente (accept/reject por token). El admin sigue usando
   * `transition()` que hace UPDATE + side effects en el camino tradicional.
   */
  async dispatchEmailsForClientResponse(
    budgetId: string,
    to: BudgetStatus,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    const proposal = await this.repository.findByIdWithProfile(budgetId);
    if (!proposal) {
      throw new NotFoundException('Presupuesto no encontrado');
    }
    await this.dispatchEmails(proposal, to);
    await this.auditService.log(
      null,
      `budget_transition_${to}`,
      'design_proposals',
      budgetId,
      undefined,
      { to, actor: 'client', ...(metadata ?? {}) },
    );
  }

  private async dispatchEmails(
    proposal: ProposalWithProfile,
    to: BudgetStatus,
  ): Promise<string | undefined> {
    const clientName = proposal.profiles?.full_name || proposal.guest_name || 'Cliente';
    const clientEmail = proposal.profiles?.email || proposal.guest_email || '';
    const budgetRef = proposal.id.slice(0, 8).toUpperCase();
    const title = proposal.title;

    switch (to) {
      case 'reviewing':
        if (clientEmail) {
          await this.safeEmail(
            clientEmail,
            `Estamos revisando tu presupuesto "${title}"`,
            () =>
              this.notificationsService.sendBudgetReviewingClient(
                clientEmail,
                clientName,
                title,
                budgetRef,
              ),
            proposal.id,
          );
        }
        return undefined;

      case 'prepared': {
        const { token } = await this.tokenService.generateToken(proposal.id);
        const respondUrl = this.buildRespondUrl(token);
        if (clientEmail) {
          const pdfUrl = proposal.admin_pdf_url || proposal.budget_url || '';
          await this.safeEmail(
            clientEmail,
            `Tu presupuesto para "${title}" está listo`,
            () =>
              this.notificationsService.sendBudgetFinalized(
                clientEmail,
                clientName,
                title,
                pdfUrl,
                undefined,
                undefined,
                undefined,
                respondUrl,
              ),
            proposal.id,
          );
        }
        return respondUrl;
      }

      case 'accepted':
        if (clientEmail) {
          await this.safeEmail(
            clientEmail,
            `¡Aceptaste! Empezamos con "${title}" 😋`,
            () =>
              this.notificationsService.sendBudgetAcceptedClient(
                clientEmail,
                clientName,
                title,
                budgetRef,
              ),
            proposal.id,
          );
        }
        await this.notificationsService
          .sendBudgetAcceptedAdmin(clientName, title, budgetRef)
          .catch((err) => this.logger.error(`Admin accept email failed: ${err}`));
        return undefined;

      case 'rejected':
        await this.notificationsService
          .sendBudgetRejectedAdmin(clientName, title, budgetRef)
          .catch((err) => this.logger.error(`Admin reject email failed: ${err}`));
        // No se notifica al cliente: ya tomó la decisión.
        return undefined;

      case 'in_progress':
        if (clientEmail) {
          await this.safeEmail(
            clientEmail,
            `Tu pedido "${title}" está en fabricación 🛠️`,
            () =>
              this.notificationsService.sendBudgetInProgressClient(
                clientEmail,
                clientName,
                title,
                budgetRef,
              ),
            proposal.id,
          );
        }
        return undefined;

      case 'completed':
        if (clientEmail) {
          await this.safeEmail(
            clientEmail,
            `¡Tu pedido "${title}" está listo!`,
            () =>
              this.notificationsService.sendBudgetCompletedClient(
                clientEmail,
                clientName,
                title,
                budgetRef,
              ),
            proposal.id,
          );
        }
        return undefined;

      default:
        return undefined;
    }
  }

  /**
   * Wrapper que loguea éxito/fallo en `budget_email_log` sin romper la transición
   * si el envío falla. El status de la transición ya se persistió antes.
   */
  private async safeEmail(
    to: string,
    subject: string,
    sender: () => Promise<void>,
    budgetId: string,
  ): Promise<void> {
    try {
      await sender();
      await this.emailLogRepository.create({
        budget_id: budgetId,
        to_email: to,
        subject,
        status: 'sent',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Email send failed (${subject} -> ${to}): ${message}`);
      await this.emailLogRepository.create({
        budget_id: budgetId,
        to_email: to,
        subject,
        status: 'failed',
        error_message: message,
      });
    }
  }
}
