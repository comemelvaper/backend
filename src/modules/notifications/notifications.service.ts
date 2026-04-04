import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailQueueService } from './email-queue.service';
import { EmailTemplates } from './email-templates';
// import { AiAgentService } from '../ai-agent/ai-agent.service';
import { SiteConfigService } from '../site-config/site-config.service';
import type { DbCoupon } from '../../common/interfaces/database.interfaces';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly adminEmails: string[];

  constructor(
    private readonly emailQueue: EmailQueueService,
    // private readonly aiAgent: AiAgentService,
    private readonly siteConfig: SiteConfigService,
    private readonly configService: ConfigService,
  ) {
    const envEmails = this.configService.get<string>('ADMIN_EMAILS');
    this.adminEmails = envEmails
      ? envEmails
          .split(',')
          .map((e) => e.trim())
          .filter(Boolean)
      : ['martasubliarte@martasubliarte.com', 'adri@martasubliarte.com'];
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
    this.logger.log(`Encolando email de bienvenida para: ${email}`);
    const { subject, html } = EmailTemplates.welcomeRegistration(name);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendVerificationEmail(
    email: string,
    name: string,
    link: string,
  ): Promise<void> {
    this.logger.log(`Encolando email de verificación para: ${email}`);
    const { subject, html } = EmailTemplates.verificationEmail(name, link);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendBudgetRequested(
    email: string,
    clientName: string,
    budgetTitle: string,
  ): Promise<void> {
    this.logger.log(`Encolando email de presupuesto solicitado para: ${email}`);
    const { subject, html } = EmailTemplates.budgetRequested(
      clientName,
      budgetTitle,
    );
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendBudgetRequestConfirmation(
    email: string,
    clientName: string,
    budgetTitle: string,
    pdfUrl?: string,
  ): Promise<void> {
    this.logger.log(
      `Encolando email de confirmación de solicitud para: ${email}`,
    );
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
      this.logger.warn(
        'sendAdminNewRequest: no admin emails configured — skipping',
      );
      return;
    }
    const { subject, html } = EmailTemplates.adminNewRequest(
      clientName,
      pdfUrl,
    );
    for (const email of emails) {
      this.logger.log(`Encolando aviso admin para nuevo presupuesto: ${email}`);
      await this.emailQueue.enqueue(email, subject, html);
    }
  }

  async sendBudgetAccepted(
    email: string,
    name?: string,
    reference?: string,
  ): Promise<void> {
    this.logger.log(`Encolando aviso de presupuesto aceptado para: ${email}`);
    const { subject, html } = EmailTemplates.budgetAccepted(name, reference);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendBudgetRejected(
    email: string,
    name?: string,
    reference?: string,
  ): Promise<void> {
    this.logger.log(`Encolando aviso de presupuesto rechazado para: ${email}`);
    const { subject, html } = EmailTemplates.budgetRejected(name, reference);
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
    // phone?: string,
  ): Promise<void> {
    this.logger.log(`Iniciando envío de presupuesto finalizado para: ${email}`);
    const { subject, html } = EmailTemplates.budgetReady(
      clientName,
      title,
      pdfUrl,
      acceptUrl,
      rejectUrl,
    );

    if (pdfBuffer) {
      const safeTitle = title.replace(/[^a-z0-9\-_]/gi, '-');
      this.logger.log(`Enviando email directo con PDF adjunto a: ${email}`);
      await this.emailQueue.sendDirectWithAttachment(email, subject, html, [
        {
          filename: `presupuesto-${safeTitle}.pdf`,
          content: Buffer.from(pdfBuffer),
        },
      ]);
    } else {
      this.logger.log(`Encolando email de presupuesto listo para: ${email}`);
      await this.emailQueue.enqueue(email, subject, html);
    }

    /*
    // Notificación proactiva por WhatsApp si el usuario tiene teléfono
    if (phone) {
      await this.aiAgent.sendProactiveMessage(
        phone,
        `¡Buenas, loco! Te aviso que ya tenés listo el presupuesto para "${title}". Miralo acá: ${pdfUrl}. Cualquier duda, chiflame.`,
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
      this.logger.warn(
        'sendAdminNewOrder: no admin emails configured — skipping',
      );
      return;
    }
    const { subject, html } = EmailTemplates.adminNewOrder(
      clientName,
      orderId,
      total,
      items,
    );
    for (const email of emails) {
      this.logger.log(
        `Encolando notificación de nuevo pedido para admin: ${email}`,
      );
      await this.emailQueue.enqueue(email, subject, html);
    }
  }

  async sendPaymentFailed(
    email: string,
    name: string,
    orderId: string,
  ): Promise<void> {
    this.logger.log(
      `Encolando email de pago fallido ${orderId} para: ${email}`,
    );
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
    this.logger.log(
      `Enviando confirmacion de pedido con PDF ${orderId} para: ${email}`,
    );
    const { subject, html } = EmailTemplates.orderConfirmation(
      name,
      orderId,
      total,
      items,
    );
    const safeId = orderId.slice(0, 8);
    await this.emailQueue.sendDirectWithAttachment(email, subject, html, [
      { filename: `pedido-${safeId}.pdf`, content: pdfBuffer },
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
    this.logger.log(
      `Encolando confirmación de pedido ${orderId} para: ${email}`,
    );
    const { subject, html } = EmailTemplates.orderConfirmation(
      name,
      orderId,
      total,
      items,
    );
    await this.emailQueue.enqueue(email, subject, html);

    /*
    if (phone) {
      await this.aiAgent.sendProactiveMessage(
        phone,
        `¡Dale que va! Recibimos tu pedido #${orderId} por ${total} EUR. Ya nos ponemos manos a la obra.`,
      );
    }
    */
  }

  async sendOrderReady(
    email: string,
    name: string,
    orderId: string,
  ): Promise<void> {
    this.logger.log(
      `Encolando aviso de pedido listo ${orderId} para: ${email}`,
    );
    const { subject, html } = EmailTemplates.orderReady(name, orderId);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendOrderShipped(
    email: string,
    name: string,
    orderId: string,
    trackingNumber?: string,
  ): Promise<void> {
    this.logger.log(
      `Encolando aviso de pedido enviado ${orderId} para: ${email}`,
    );
    const { subject, html } = EmailTemplates.orderShipped(
      name,
      orderId,
      trackingNumber,
    );
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendOrderDelivered(
    email: string,
    name: string,
    orderId: string,
  ): Promise<void> {
    this.logger.log(
      `Encolando aviso de pedido entregado ${orderId} para: ${email}`,
    );
    const { subject, html } = EmailTemplates.orderDelivered(name, orderId);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendCouponGift(
    email: string,
    name: string,
    coupon: DbCoupon,
  ): Promise<void> {
    this.logger.log(`Encolando regalo de cupón para: ${email}`);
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
      this.logger.warn(
        'sendDisputeEmail: no admin emails configured — skipping',
      );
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
      this.logger.log(
        `Encolando reclamación de pedido ${data.reference} para: ${email}`,
      );
      await this.emailQueue.enqueue(email, subject, html);
    }
  }

  async sendAdminNotification(message: string): Promise<void> {
    const emails = await this.getAdminEmails();
    if (emails.length === 0) {
      this.logger.warn(
        'sendAdminNotification: no admin emails configured — skipping',
      );
      return;
    }
    const { subject, html } = EmailTemplates.adminNotification(
      'Aviso del Sistema',
      message,
    );
    for (const email of emails) {
      this.logger.log(`Encolando notificación administrativa para: ${email}`);
      await this.emailQueue.enqueue(email, subject, html);
    }
  }

  async sendConversationReply(
    email: string,
    clientName: string,
    messagePreview: string,
  ): Promise<void> {
    this.logger.log(`Encolando notificación de respuesta para: ${email}`);
    const { subject, html } = EmailTemplates.conversationReply(
      clientName,
      messagePreview,
    );
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendCustomRequestResponse(
    email: string,
    clientName: string,
    adminResponse: string,
    proposedPrice: number,
  ): Promise<void> {
    this.logger.log(
      `Encolando respuesta de solicitud personalizada para: ${email}`,
    );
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
    this.logger.log(`Encolando notificación de producto para: ${email}`);
    const { subject, html } = EmailTemplates.productUpdateNotification(
      subscriberName,
      productName,
      changeType,
    );
    await this.emailQueue.enqueue(email, subject, html);
  }
}
