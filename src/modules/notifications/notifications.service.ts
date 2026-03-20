import { Injectable, Logger } from '@nestjs/common';
import { EmailQueueService } from './email-queue.service';
import { EmailTemplates } from './email-templates';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly emailQueue: EmailQueueService) {}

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

  async sendBudgetFinalized(
    email: string,
    clientName: string,
    title: string,
    pdfUrl: string,
  ): Promise<void> {
    const { subject, html } = EmailTemplates.budgetReady(
      clientName,
      title,
      pdfUrl,
    );
    await this.emailQueue.enqueue(email, subject, html);
  }

  async sendOrderConfirmation(
    email: string,
    name: string,
    orderId: string,
    total: number,
    items: { name: string; quantity: number; price: number }[],
  ): Promise<void> {
    const { subject, html } = EmailTemplates.orderConfirmation(
      name,
      orderId,
      total,
      items,
    );
    await this.emailQueue.enqueue(email, subject, html);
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

  async sendAdminNotification(message: string): Promise<void> {
    const { subject, html } = EmailTemplates.adminNotification(
      'Aviso del Sistema',
      message,
    );
    await this.emailQueue.enqueue('admin@marta.com', subject, html);
  }
}
