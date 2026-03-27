import { Injectable, Logger } from '@nestjs/common';
import { EmailQueueService } from './email-queue.service';
import { EmailTemplates } from './email-templates';
// import { AiAgentService } from '../ai-agent/ai-agent.service';
import { SiteConfigService } from '../site-config/site-config.service';
import type { DbCoupon } from '../../common/interfaces/database.interfaces';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly emailQueue: EmailQueueService,
    // private readonly aiAgent: AiAgentService,
    private readonly siteConfig: SiteConfigService,
  ) {}

  private async getAdminEmail(): Promise<string | null> {
    const email = await this.siteConfig.getConfig('admin_email');
    return email || null;
  }

  async sendWelcomeRegistration(email: string, name: string): Promise<void> {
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
    const { subject, html } = EmailTemplates.budgetRequestConfirmation(
      clientName,
      budgetTitle,
      pdfUrl,
    );
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendAdminNewRequest(clientName: string, pdfUrl: string): Promise<void> {
    const adminEmail = await this.getAdminEmail();
    if (!adminEmail) {
      this.logger.warn(
        'sendAdminNewRequest: admin_email not configured in site_config — skipping',
      );
      return;
    }
    const { subject, html } = EmailTemplates.adminNewRequest(
      clientName,
      pdfUrl,
    );
    await this.emailQueue.enqueue(adminEmail, subject, html);
  }

  async sendBudgetAccepted(email: string): Promise<void> {
    const { subject, html } = EmailTemplates.budgetAccepted();
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendBudgetRejected(email: string): Promise<void> {
    const { subject, html } = EmailTemplates.budgetRejected();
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
    const { subject, html } = EmailTemplates.budgetReady(
      clientName,
      title,
      pdfUrl,
      acceptUrl,
      rejectUrl,
    );

    if (pdfBuffer) {
      const safeTitle = title.replace(/[^a-z0-9\-_]/gi, '-');
      await this.emailQueue.sendDirectWithAttachment(email, subject, html, [
        {
          filename: `presupuesto-${safeTitle}.pdf`,
          content: Buffer.from(pdfBuffer),
        },
      ]);
    } else {
      await this.emailQueue.enqueue(email, subject, html);
    }

    /*
    // Notificación proactiva por WhatsApp si el usuario tiene teléfono
    if (phone) {
      await this.aiAgent.sendProactiveMessage(
        phone,
        \`¡Buenas, loco! Te aviso que ya tenés listo el presupuesto para "${title}". Miralo acá: ${pdfUrl}. Cualquier duda, chiflame.\`,
      );
    }
    */
  }

  async sendOrderConfirmation(
    email: string,
    name: string,
    orderId: string,
    total: number,
    items: { name: string; quantity: number; price: number }[],
    // phone?: string,
  ): Promise<void> {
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
        \`¡Dale que va! Recibimos tu pedido #${orderId} por ${total} EUR. Ya nos ponemos manos a la obra.\`,
      );
    }
    */
  }

  async sendOrderReady(
    email: string,
    name: string,
    orderId: string,
  ): Promise<void> {
    const { subject, html } = EmailTemplates.orderReady(name, orderId);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendOrderShipped(
    email: string,
    name: string,
    orderId: string,
    trackingNumber?: string,
  ): Promise<void> {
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
    const { subject, html } = EmailTemplates.orderDelivered(name, orderId);
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendCouponGift(
    email: string,
    name: string,
    coupon: DbCoupon,
  ): Promise<void> {
    const { subject, html } = EmailTemplates.couponGift(
      name,
      coupon.code,
      coupon.discount_type,
      coupon.discount_value,
      coupon.expiry_date,
    );
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendAdminNotification(message: string): Promise<void> {
    const adminEmail = await this.getAdminEmail();
    if (!adminEmail) {
      this.logger.warn(
        'sendAdminNotification: admin_email not configured in site_config — skipping',
      );
      return;
    }
    const { subject, html } = EmailTemplates.adminNotification(
      'Aviso del Sistema',
      message,
    );
    await this.emailQueue.enqueue(adminEmail, subject, html);
  }
}
