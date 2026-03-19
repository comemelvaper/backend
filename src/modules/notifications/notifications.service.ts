import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

interface EmailResponse {
  id: string;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private resend: Resend;

  constructor(private readonly configService: ConfigService) {
    this.resend = new Resend(this.configService.get<string>('RESEND_API_KEY'));
  }

  /**
   * Envía una notificación de presupuesto recibido.
   */
  async sendBudgetRequested(
    email: string,
    clientName: string,
    budgetTitle: string,
  ): Promise<EmailResponse | undefined> {
    const subject = `Recibimos tu solicitud: ${budgetTitle}`;
    const html = `
      <div style="font-family: sans-serif; padding: 40px; color: #0f172a;">
        <h1 style="font-size: 24px; font-weight: 900;">Hola ${clientName}!</h1>
        <p style="font-size: 16px; line-height: 1.6;">Marta ya ha recibido tu solicitud de presupuesto para <strong>"${budgetTitle}"</strong>.</p>
        <p>Estamos revisando los detalles y pronto recibirás una propuesta personalizada en tu perfil.</p>
        <div style="margin-top: 40px; border-top: 1px solid #eee; padding-top: 20px;">
          <p style="font-size: 12px; color: #94a3b8;">martaDesigns - Hecho con amor.</p>
        </div>
      </div>
    `;

    return this.sendEmail(email, subject, html);
  }

  /**
   * Envía notificación de pedido listo (disparado por Admin).
   */
  async sendOrderReady(
    email: string,
    orderNumber: string,
  ): Promise<EmailResponse | undefined> {
    const subject = `Tu pedido #${orderNumber} ya esta listo!`;
    const html = `
      <div style="font-family: sans-serif; padding: 40px; color: #0f172a;">
        <h1 style="font-size: 24px; font-weight: 900;">Buenas noticias!</h1>
        <p style="font-size: 16px; line-height: 1.6;">Tu pedido <strong>#${orderNumber}</strong> ya está terminado y listo para ser entregado.</p>
        <p>Pronto recibirás la información de seguimiento o entrega.</p>
        <a href="https://marta-web-seven.vercel.app/profile" style="display: inline-block; padding: 12px 24px; background: #0f172a; color: white; text-decoration: none; border-radius: 8px; font-weight: 800; margin-top: 20px;">Ver mi pedido</a>
      </div>
    `;

    return this.sendEmail(email, subject, html);
  }

  /**
   * Envía notificación de presupuesto finalizado con enlace al PDF.
   */
  async sendBudgetFinalized(
    email: string,
    clientName: string,
    title: string,
    pdfUrl: string,
  ): Promise<EmailResponse | undefined> {
    const subject = `Tu presupuesto para "${title}" esta listo`;
    const html = `
      <div style="font-family: sans-serif; padding: 40px; color: #0f172a; max-width: 600px; margin: 0 auto; border: 1px solid #f1f5f9; border-radius: 24px;">
        <h1 style="font-size: 24px; font-weight: 900;">Hola ${clientName}!</h1>
        <p style="font-size: 16px; line-height: 1.6;">Buenas noticias: Marta ha finalizado el presupuesto para tu proyecto.</p>
        <div style="margin: 32px 0;">
          <a href="${pdfUrl}" style="background: #0f172a; color: white; padding: 16px 32px; border-radius: 12px; text-decoration: none; font-weight: 800; display: inline-block;">Descargar Presupuesto PDF</a>
        </div>
        <p style="font-size: 14px; color: #64748b;">Podrás aceptar o rechazar esta propuesta directamente desde tu perfil en la web.</p>
      </div>
    `;
    return this.sendEmail(email, subject, html);
  }

  private async sendEmail(
    to: string,
    subject: string,
    html: string,
  ): Promise<EmailResponse | undefined> {
    try {
      const { data, error } = await this.resend.emails.send({
        from: 'martaDesigns <hola@martadesigns.com>',
        to: [to],
        subject,
        html,
      });

      if (error) {
        this.logger.error(`Error enviando email a ${to}: ${error.message}`);
        return;
      }
      this.logger.log(`Email enviado con éxito a ${to}`);
      return data as EmailResponse | undefined;
    } catch (e) {
      this.logger.error(
        `Excepción enviando email: ${e instanceof Error ? e.message : 'Unknown error'}`,
      );
      return;
    }
  }
}
