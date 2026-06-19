import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { EmailQueueService } from './email-queue.service';
import { EmailTemplates } from './email-templates';
// import { AiAgentService } from '../ai-agent/ai-agent.service';
import { SiteConfigService } from '../site-config/site-config.service';
import type { DbCoupon } from '../../common/interfaces/database.interfaces';

@Injectable()
export class NotificationsService {
  private readonly adminEmails: string[];

  constructor(
    @InjectPinoLogger(NotificationsService.name)
    private readonly logger: PinoLogger,
    private readonly emailQueue: EmailQueueService,
    // private readonly aiAgent: AiAgentService,
    private readonly siteConfig: SiteConfigService,
    private readonly configService: ConfigService,
  ) {
    // Prioridad: ADMIN_NOTIFICATIONS_EMAIL (nuevo flow state machine) > ADMIN_EMAILS > fallback.
    const notificationsEmail = this.configService.get<string>('ADMIN_NOTIFICATIONS_EMAIL');
    const envEmails = this.configService.get<string>('ADMIN_EMAILS');
    if (notificationsEmail) {
      this.adminEmails = notificationsEmail
        .split(',')
        .map((e) => e.trim())
        .filter(Boolean);
    } else if (envEmails) {
      this.adminEmails = envEmails
        .split(',')
        .map((e) => e.trim())
        .filter(Boolean);
    } else {
      this.adminEmails = ['info@martasubliarte.com'];
    }
  }

  private async getAdminEmails(): Promise<string[]> {
    // Prefer env var, fall back to site_config for backward compatibility
    if (this.adminEmails.length > 0) return this.adminEmails;
    const email = await this.siteConfig.getConfig('admin_email');
    return email ? [email] : [];
  }

  private async getAdminEmail(): Promise<string | null> {
    const emails = await this.getAdminEmails();
    return emails[0] ?? null;
  }

  async sendWelcomeRegistration(email: string, name: string): Promise<void> {
    this.logger.info(`Encolando email de bienvenida para: ${email}`);
    const { subject, html } = EmailTemplates.welcomeRegistration(name);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendVerificationEmail(email: string, name: string, link: string): Promise<void> {
    this.logger.info(`Encolando email de verificación para: ${email}`);
    const { subject, html } = EmailTemplates.verificationEmail(name, link);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendBudgetRequested(email: string, clientName: string, budgetTitle: string): Promise<void> {
    this.logger.info(`Encolando email de presupuesto solicitado para: ${email}`);
    const { subject, html } = EmailTemplates.budgetRequested(clientName, budgetTitle);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendBudgetRequestConfirmation(
    email: string,
    clientName: string,
    budgetTitle: string,
    pdfUrl?: string,
  ): Promise<void> {
    this.logger.info(`Encolando email de confirmación de solicitud para: ${email}`);
    const { subject, html } = EmailTemplates.budgetRequestConfirmation(
      clientName,
      budgetTitle,
      pdfUrl,
    );
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendAdminNewRequest(clientName: string, pdfUrl: string): Promise<void> {
    const emails = await this.getAdminEmails();
    if (emails.length === 0) {
      this.logger.warn('sendAdminNewRequest: no admin emails configured — skipping');
      return;
    }
    const { subject, html } = EmailTemplates.adminNewRequest(clientName, pdfUrl);
    for (const email of emails) {
      this.logger.info(`Encolando aviso admin para nuevo presupuesto: ${email}`);
      await this.emailQueue.enqueue(email, subject, html);
    }
  }

  async sendBudgetAccepted(email: string, name?: string, reference?: string): Promise<void> {
    this.logger.info(`Encolando aviso de presupuesto aceptado para: ${email}`);
    const { subject, html } = EmailTemplates.budgetAccepted(name, reference);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendBudgetRejected(email: string, name?: string, reference?: string): Promise<void> {
    this.logger.info(`Encolando aviso de presupuesto rechazado para: ${email}`);
    const { subject, html } = EmailTemplates.budgetRejected(name, reference);
    await this.emailQueue.enqueue(email, subject, html);
  }

  // ─── Nuevo flujo de presupuestos (state machine) ────────────────────────

  async sendBudgetCreatedClient(
    email: string,
    clientName: string,
    title: string,
    budgetRef: string,
    pdfBuffer?: Uint8Array,
  ): Promise<void> {
    this.logger.info(`Enviando email de solicitud creada al cliente: ${email}`);
    const { subject, html } = EmailTemplates.budgetCreatedClient(clientName, title, budgetRef);
    if (pdfBuffer) {
      const safeName = clientName.replace(/[^a-z0-9\-_\s]/gi, '').trim() || 'cliente';
      await this.emailQueue.sendDirectWithAttachment(email, subject, html, [
        { filename: `Presupuesto ${safeName} ${budgetRef}.pdf`, content: Buffer.from(pdfBuffer) },
      ]);
    } else {
      await this.emailQueue.enqueue(email, subject, html);
    }
  }

  async sendBudgetCreatedAdmin(
    clientName: string,
    clientEmail: string,
    title: string,
    budgetRef: string,
    clientPhone?: string | null,
  ): Promise<void> {
    const emails = await this.getAdminEmails();
    if (emails.length === 0) {
      this.logger.warn('sendBudgetCreatedAdmin: no admin emails configured — skipping');
      return;
    }
    const { subject, html } = EmailTemplates.budgetCreatedAdmin(
      clientName,
      title,
      budgetRef,
      clientEmail,
      clientPhone,
    );
    for (const email of emails) {
      this.logger.info(`Encolando aviso admin de nuevo presupuesto: ${email}`);
      await this.emailQueue.enqueue(email, subject, html);
    }
  }

  async sendBudgetReviewingClient(
    email: string,
    clientName: string,
    title: string,
    budgetRef: string,
  ): Promise<void> {
    this.logger.info(`Encolando aviso de presupuesto en revisión para: ${email}`);
    const { subject, html } = EmailTemplates.budgetReviewingClient(clientName, title, budgetRef);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendBudgetAcceptedClient(
    email: string,
    clientName: string,
    title: string,
    budgetRef: string,
  ): Promise<void> {
    this.logger.info(`Encolando aviso de presupuesto aceptado (nuevo flow) para: ${email}`);
    const { subject, html } = EmailTemplates.budgetAcceptedClient(clientName, title, budgetRef);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendBudgetAcceptedAdmin(
    clientName: string,
    title: string,
    budgetRef: string,
  ): Promise<void> {
    const emails = await this.getAdminEmails();
    if (emails.length === 0) {
      this.logger.warn('sendBudgetAcceptedAdmin: no admin emails configured — skipping');
      return;
    }
    const { subject, html } = EmailTemplates.budgetAcceptedAdmin(clientName, budgetRef, title);
    for (const email of emails) {
      this.logger.info(`Encolando aviso admin de presupuesto aceptado: ${email}`);
      await this.emailQueue.enqueue(email, subject, html);
    }
  }

  async sendBudgetRejectedAdmin(
    clientName: string,
    title: string,
    budgetRef: string,
  ): Promise<void> {
    const emails = await this.getAdminEmails();
    if (emails.length === 0) {
      this.logger.warn('sendBudgetRejectedAdmin: no admin emails configured — skipping');
      return;
    }
    const { subject, html } = EmailTemplates.budgetRejectedAdmin(clientName, budgetRef, title);
    for (const email of emails) {
      this.logger.info(`Encolando aviso admin de presupuesto rechazado: ${email}`);
      await this.emailQueue.enqueue(email, subject, html);
    }
  }

  async sendBudgetInProgressClient(
    email: string,
    clientName: string,
    title: string,
    budgetRef: string,
  ): Promise<void> {
    this.logger.info(`Encolando aviso de pedido en fabricación para: ${email}`);
    const { subject, html } = EmailTemplates.budgetInProgressClient(clientName, title, budgetRef);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendBudgetCompletedClient(
    email: string,
    clientName: string,
    title: string,
    budgetRef: string,
  ): Promise<void> {
    this.logger.info(`Encolando aviso de pedido finalizado para: ${email}`);
    const { subject, html } = EmailTemplates.budgetCompletedClient(clientName, title, budgetRef);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendBudgetFinalized(
    email: string,
    clientName: string,
    title: string,
    pdfUrl: string,
    pdfBuffer?: Uint8Array,
    acceptUrl?: string,
    rejectUrl?: string,
    respondUrl?: string,
    // phone?: string,
  ): Promise<void> {
    this.logger.info(`Iniciando envío de presupuesto finalizado para: ${email}`);
    const { subject, html } = EmailTemplates.budgetReady(
      clientName,
      title,
      pdfUrl,
      acceptUrl,
      rejectUrl,
      respondUrl,
    );

    if (pdfBuffer) {
      this.logger.info(`Enviando email directo con PDF adjunto a: ${email}`);
      await this.emailQueue.sendDirectWithAttachment(email, subject, html, [
        {
          filename: `Presupuesto ${clientName}.pdf`,
          content: Buffer.from(pdfBuffer),
        },
      ]);
    } else {
      this.logger.info(`Encolando email de presupuesto listo para: ${email}`);
      await this.emailQueue.enqueue(email, subject, html);
    }

    /*
    // Notificación proactiva por WhatsApp si el usuario tiene teléfono
    if (phone) {
      await this.aiAgent.sendProactiveMessage(
        phone,
        `¡Hola! Te informo de que ya tienes listo el presupuesto para "${title}". Puedes verlo aquí: ${pdfUrl}. Cualquier duda, avísame.`,
      );
    }
    */
  }

  async sendAdminNewOrder(
    clientName: string,
    orderId: string,
    total: number,
    items: { name: string; quantity: number; price: number }[],
  ): Promise<void> {
    const emails = await this.getAdminEmails();
    if (emails.length === 0) {
      this.logger.warn('sendAdminNewOrder: no admin emails configured — skipping');
      return;
    }
    const { subject, html } = EmailTemplates.adminNewOrder(clientName, orderId, total, items);
    for (const email of emails) {
      this.logger.info(`Encolando notificación de nuevo pedido para admin: ${email}`);
      await this.emailQueue.enqueue(email, subject, html);
    }
  }

  async sendPaymentFailed(email: string, name: string, orderId: string): Promise<void> {
    this.logger.info(`Encolando email de pago fallido ${orderId} para: ${email}`);
    const { subject, html } = EmailTemplates.paymentFailed(name, orderId);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendOrderConfirmationWithPdf(
    email: string,
    name: string,
    orderId: string,
    total: number,
    items: { name: string; quantity: number; price: number }[],
    pdfBuffer: Buffer,
  ): Promise<void> {
    this.logger.info(`Enviando confirmacion de pedido con PDF ${orderId} para: ${email}`);
    const { subject, html } = EmailTemplates.orderConfirmation(name, orderId, total, items);
    const safeId = orderId.slice(0, 8).toUpperCase();
    await this.emailQueue.sendDirectWithAttachment(email, subject, html, [
      { filename: `Pedido ${safeId}.pdf`, content: pdfBuffer },
    ]);
  }

  async sendOrderConfirmation(
    email: string,
    name: string,
    orderId: string,
    total: number,
    items: { name: string; quantity: number; price: number }[],
    // phone?: string,
  ): Promise<void> {
    this.logger.info(`Encolando confirmación de pedido ${orderId} para: ${email}`);
    const { subject, html } = EmailTemplates.orderConfirmation(name, orderId, total, items);
    await this.emailQueue.enqueue(email, subject, html);

    /*
    if (phone) {
      await this.aiAgent.sendProactiveMessage(
        phone,
        `¡Hola! Hemos recibido tu pedido #${orderId} por ${total} EUR. Ya nos hemos puesto manos a la obra.`,
      );
    }
    */
  }

  async sendOrderReady(email: string, name: string, orderId: string): Promise<void> {
    this.logger.info(`Encolando aviso de pedido listo ${orderId} para: ${email}`);
    const { subject, html } = EmailTemplates.orderReady(name, orderId);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendOrderShipped(
    email: string,
    name: string,
    orderId: string,
    trackingNumber?: string,
  ): Promise<void> {
    this.logger.info(`Encolando aviso de pedido enviado ${orderId} para: ${email}`);
    const { subject, html } = EmailTemplates.orderShipped(name, orderId, trackingNumber);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendOrderDelivered(email: string, name: string, orderId: string): Promise<void> {
    this.logger.info(`Encolando aviso de pedido entregado ${orderId} para: ${email}`);
    const { subject, html } = EmailTemplates.orderDelivered(name, orderId);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendCouponGift(email: string, name: string, coupon: DbCoupon): Promise<void> {
    this.logger.info(`Encolando regalo de cupón para: ${email}`);
    const { subject, html } = EmailTemplates.couponGift(
      name,
      coupon.code,
      coupon.discount_type,
      coupon.discount_value,
      coupon.expiry_date,
    );
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendDisputeEmail(data: {
    orderId: string;
    reference: string;
    userId: string;
    reason: string;
    description: string;
  }): Promise<void> {
    const reasonLabels: Record<string, string> = {
      not_received: 'No recibió el pedido',
      damaged: 'Llegó dañado',
      wrong_item: 'Producto incorrecto',
      quality: 'Problema de calidad',
      other: 'Otro',
    };

    const emails = await this.getAdminEmails();
    if (emails.length === 0) {
      this.logger.warn('sendDisputeEmail: no admin emails configured — skipping');
      return;
    }

    const subject = `⚠️ Reclamación pedido ${data.reference}`;
    const html = `
      <h2>Nueva reclamación recibida</h2>
      <p><strong>Pedido:</strong> ${data.reference}</p>
      <p><strong>ID:</strong> ${data.orderId}</p>
      <p><strong>Usuario:</strong> ${data.userId}</p>
      <p><strong>Motivo:</strong> ${reasonLabels[data.reason] ?? data.reason}</p>
      <p><strong>Descripción:</strong></p>
      <p>${data.description}</p>
    `;

    for (const email of emails) {
      this.logger.info(`Encolando reclamación de pedido ${data.reference} para: ${email}`);
      await this.emailQueue.enqueue(email, subject, html);
    }
  }

  async sendAdminNotification(message: string): Promise<void> {
    const emails = await this.getAdminEmails();
    if (emails.length === 0) {
      this.logger.warn('sendAdminNotification: no admin emails configured — skipping');
      return;
    }
    const { subject, html } = EmailTemplates.adminNotification('Aviso del Sistema', message);
    for (const email of emails) {
      this.logger.info(`Encolando notificación administrativa para: ${email}`);
      await this.emailQueue.enqueue(email, subject, html);
    }
  }

  async sendConversationReply(
    email: string,
    clientName: string,
    messagePreview: string,
  ): Promise<void> {
    this.logger.info(`Encolando notificación de respuesta para: ${email}`);
    const { subject, html } = EmailTemplates.conversationReply(clientName, messagePreview);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendCustomRequestResponse(
    email: string,
    clientName: string,
    adminResponse: string,
    proposedPrice: number,
  ): Promise<void> {
    this.logger.info(`Encolando respuesta de solicitud personalizada para: ${email}`);
    const { subject, html } = EmailTemplates.customRequestResponse(
      clientName,
      adminResponse,
      proposedPrice,
    );
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendProductUpdateNotification(
    email: string,
    subscriberName: string,
    productName: string,
    changeType: 'price_change' | 'new_product',
  ): Promise<void> {
    this.logger.info(`Encolando notificación de producto para: ${email}`);
    const { subject, html } = EmailTemplates.productUpdateNotification(
      subscriberName,
      productName,
      changeType,
    );
    await this.emailQueue.enqueue(email, subject, html);
  }
}
