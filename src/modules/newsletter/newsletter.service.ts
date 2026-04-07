import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { EmailQueueService } from '../notifications/email-queue.service';
import { buildCampaignEmail } from '../notifications/email-templates';
import type {
  DbNewsletterSubscriber,
  DbNewsletterCampaign,
} from '../../common/interfaces/database.interfaces';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';

interface CampaignStats {
  totalRecipients: number;
  totalSent: number;
  totalFailed: number;
  status: string;
}

@Injectable()
export class NewsletterService {
  private readonly logger = new Logger(NewsletterService.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly emailQueue: EmailQueueService,
  ) {}

  /**
   * Subscribe an email (upsert: reactivates if previously unsubscribed).
   */
  async subscribe(
    email: string,
    fullName?: string,
  ): Promise<{ message: string }> {
    const client = this.supabaseService.getAdminClient();
    const normalizedEmail = email.toLowerCase().trim();

    // Check if already exists
    const { data: existing } = await client
      .from('newsletter_subscribers')
      .select('id, active')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (existing) {
      // Reactivate if inactive
      if (!existing.active) {
        const { error } = await client
          .from('newsletter_subscribers')
          .update({
            active: true,
            unsubscribed_at: null,
            full_name: fullName ?? null,
          })
          .eq('id', existing.id);
        if (error) {
          this.logger.error(`Error reactivating subscriber: ${error.message}`);
          throw new InternalServerErrorException(
            'No se pudo completar la suscripción. Intentá de nuevo.',
          );
        }

        await this.emailQueue.enqueue(
          normalizedEmail,
          '¡Bienvenido de nuevo a Marta Subliarte!',
          this.buildWelcomeEmail(fullName),
        );

        return {
          message: '¡Te suscribiste a nuestras novedades!',
        };
      }
      return { message: 'Ya estás suscrito a nuestras novedades' };
    }

    // Insert new subscriber
    const { error } = await client.from('newsletter_subscribers').insert({
      email: normalizedEmail,
      full_name: fullName ?? null,
      source: 'website',
      active: true,
    });

    if (error) {
      this.logger.error(`Error subscribing: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudo completar la suscripción. Intentá de nuevo.',
      );
    }
    this.logger.log(`New newsletter subscriber: ${normalizedEmail}`);

    await this.emailQueue.enqueue(
      normalizedEmail,
      '¡Gracias por suscribirte a Marta Subliarte!',
      this.buildWelcomeEmail(fullName),
    );

    return { message: '¡Te suscribiste a nuestras novedades!' };
  }

  /**
   * Unsubscribe an email.
   */
  async unsubscribe(email: string): Promise<{ message: string }> {
    const client = this.supabaseService.getAdminClient();
    const normalizedEmail = email.toLowerCase().trim();

    const { data: subscriber, error: fetchError } = await client
      .from('newsletter_subscribers')
      .select('id, active')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (fetchError) {
      this.logger.error(`Error fetching subscriber: ${fetchError.message}`);
      throw new InternalServerErrorException(
        'No se pudo procesar la desuscripción. Intentá de nuevo.',
      );
    }

    if (!subscriber) {
      return { message: 'Ese email no está en nuestra lista de novedades' };
    }

    if (!subscriber.active) {
      return { message: 'Ya estás desuscrito de nuestras novedades' };
    }

    const { error } = await client
      .from('newsletter_subscribers')
      .update({
        active: false,
        unsubscribed_at: new Date().toISOString(),
      })
      .eq('id', subscriber.id);

    if (error) {
      this.logger.error(`Error unsubscribing: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudo procesar la desuscripción. Intentá de nuevo.',
      );
    }
    this.logger.log(`Newsletter unsubscribe: ${normalizedEmail}`);
    return { message: 'Te desuscribiste correctamente de nuestras novedades' };
  }

  /**
   * Update subscriber preferences.
   */
  async updatePreferences(
    email: string,
    preferences: unknown,
  ): Promise<{ message: string }> {
    const client = this.supabaseService.getAdminClient();
    const normalizedEmail = email.toLowerCase().trim();

    const { error } = await client
      .from('newsletter_subscribers')
      .update({ preferences })
      .eq('email', normalizedEmail);

    if (error) {
      this.logger.error(`Error updating preferences: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudieron actualizar las preferencias.',
      );
    }

    return { message: 'Preferencias actualizadas correctamente.' };
  }

  /**
   * List subscribers (admin, paginated).
   */
  async getSubscribers(
    pagination: PaginationDto,
    search?: string,
  ): Promise<PaginatedResponse<DbNewsletterSubscriber>> {
    const client = this.supabaseService.getAdminClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let countQuery = client
      .from('newsletter_subscribers')
      .select('id', { count: 'exact', head: true });

    let dataQuery = client
      .from('newsletter_subscribers')
      .select(
        'id, email, full_name, user_id, subscribed_at, unsubscribed_at, active, source',
      );

    if (search) {
      const pattern = `%${search}%`;
      countQuery = countQuery.or(
        `email.ilike.${pattern},full_name.ilike.${pattern}`,
      );
      dataQuery = dataQuery.or(
        `email.ilike.${pattern},full_name.ilike.${pattern}`,
      );
    }

    const { count } = await countQuery;
    const { data, error } = await dataQuery
      .order('subscribed_at', { ascending: false })
      .range(from, to);

    if (error) {
      this.logger.error(`Newsletter error: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al procesar la operación. Intentá de nuevo.',
      );
    }

    const total = count ?? 0;
    return {
      data: (data ?? []) as DbNewsletterSubscriber[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * List campaigns (admin, paginated).
   */
  async getCampaigns(
    pagination: PaginationDto,
  ): Promise<PaginatedResponse<DbNewsletterCampaign>> {
    const client = this.supabaseService.getAdminClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { count } = await client
      .from('newsletter_campaigns')
      .select('id', { count: 'exact', head: true });

    const { data, error } = await client
      .from('newsletter_campaigns')
      .select(
        'id, subject, html_content, plain_text, status, scheduled_at, sent_at, total_recipients, total_sent, total_failed, created_at, updated_at',
      )
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      this.logger.error(`Newsletter error: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al procesar la operación. Intentá de nuevo.',
      );
    }

    const total = count ?? 0;
    return {
      data: (data ?? []) as DbNewsletterCampaign[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Create a new campaign (draft).
   */
  async createCampaign(
    subject: string,
    htmlContent: string,
    signature?: string,
    plainText?: string,
  ): Promise<DbNewsletterCampaign> {
    const client = this.supabaseService.getAdminClient();

    const { data, error } = await client
      .from('newsletter_campaigns')
      .insert({
        subject,
        html_content: htmlContent,
        signature: signature ?? null,
        plain_text: plainText ?? null,
        status: 'draft',
        total_recipients: 0,
        total_sent: 0,
        total_failed: 0,
      })
      .select(
        'id, subject, html_content, signature, plain_text, status, scheduled_at, sent_at, total_recipients, total_sent, total_failed, created_at, updated_at',
      )
      .single();

    if (error) {
      this.logger.error(`Newsletter error: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al procesar la operación. Intentá de nuevo.',
      );
    }
    this.logger.log(`Campaign created: ${subject}`);
    return data as DbNewsletterCampaign;
  }

  /**
   * Update an existing draft campaign.
   */
  async updateCampaign(
    id: string,
    updates: {
      subject?: string;
      htmlContent?: string;
      signature?: string;
      plainText?: string;
    },
  ): Promise<DbNewsletterCampaign> {
    const client = this.supabaseService.getAdminClient();

    // Verify campaign exists and is draft
    const { data: campaign, error: fetchError } = await client
      .from('newsletter_campaigns')
      .select('id, status')
      .eq('id', id)
      .single();

    if (fetchError || !campaign)
      throw new NotFoundException('Campana no encontrada');
    if ((campaign as DbNewsletterCampaign).status !== 'draft') {
      throw new BadRequestException(
        'Solo se pueden editar campanas en estado borrador',
      );
    }

    const updateData: Record<string, unknown> = {};
    if (updates.subject !== undefined) updateData.subject = updates.subject;
    if (updates.htmlContent !== undefined)
      updateData.html_content = updates.htmlContent;
    if (updates.signature !== undefined)
      updateData.signature = updates.signature || null;
    if (updates.plainText !== undefined)
      updateData.plain_text = updates.plainText;

    const { data, error } = await client
      .from('newsletter_campaigns')
      .update(updateData)
      .eq('id', id)
      .select(
        'id, subject, html_content, signature, plain_text, status, scheduled_at, sent_at, total_recipients, total_sent, total_failed, created_at, updated_at',
      )
      .single();

    if (error) {
      this.logger.error(`Newsletter error: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al procesar la operación. Intentá de nuevo.',
      );
    }
    return data as DbNewsletterCampaign;
  }

  /**
   * Send a campaign to all active subscribers.
   * Iterates subscribers, queues each email, tracks in send_log, updates counters.
   */
  async sendCampaign(campaignId: string): Promise<{ message: string }> {
    const client = this.supabaseService.getAdminClient();

    // 1. Fetch and validate campaign
    const { data: campaign, error: fetchError } = await client
      .from('newsletter_campaigns')
      .select(
        'id, subject, html_content, signature, plain_text, status, scheduled_at, sent_at, total_recipients, total_sent, total_failed, created_at, updated_at',
      )
      .eq('id', campaignId)
      .single();

    if (fetchError || !campaign)
      throw new NotFoundException('Campana no encontrada');
    const typedCampaign = campaign as DbNewsletterCampaign;

    if (typedCampaign.status !== 'draft') {
      throw new BadRequestException(
        'Solo se pueden enviar campanas en estado borrador',
      );
    }

    // 2. Mark as sending
    await client
      .from('newsletter_campaigns')
      .update({ status: 'sending' })
      .eq('id', campaignId);

    // 3. Fetch all active subscribers
    const { data: subscribers, error: subError } = await client
      .from('newsletter_subscribers')
      .select('id, email, full_name')
      .eq('active', true);

    if (subError) throw new InternalServerErrorException(subError.message);

    const activeSubscribers = (subscribers ?? []) as Array<{
      id: string;
      email: string;
      full_name: string | null;
    }>;

    const totalRecipients = activeSubscribers.length;

    // Update total_recipients
    await client
      .from('newsletter_campaigns')
      .update({ total_recipients: totalRecipients })
      .eq('id', campaignId);

    // 4. Queue emails and track in send_log
    let totalSent = 0;
    let totalFailed = 0;

    for (const subscriber of activeSubscribers) {
      try {
        // Create send log entry
        await client.from('newsletter_send_log').insert({
          campaign_id: campaignId,
          subscriber_id: subscriber.id,
          status: 'pending',
        });

        // Wrap content in brand template, replacing default signature if custom one provided
        const finalHtml = buildCampaignEmail(
          typedCampaign.html_content,
          typedCampaign.signature,
        );

        // Queue the email
        await this.emailQueue.enqueue(
          subscriber.email,
          typedCampaign.subject,
          finalHtml,
        );

        // Update send log to sent
        await client
          .from('newsletter_send_log')
          .update({ status: 'sent', sent_at: new Date().toISOString() })
          .eq('campaign_id', campaignId)
          .eq('subscriber_id', subscriber.id);

        totalSent++;
      } catch (err) {
        totalFailed++;
        const errMsg = err instanceof Error ? err.message : 'Unknown error';
        this.logger.error(
          `Failed to queue email for ${subscriber.email}: ${errMsg}`,
        );

        // Update send log to failed
        await client
          .from('newsletter_send_log')
          .update({ status: 'failed', error_message: errMsg })
          .eq('campaign_id', campaignId)
          .eq('subscriber_id', subscriber.id);
      }
    }

    // 5. Update campaign counters and status
    const finalStatus = totalFailed === totalRecipients ? 'failed' : 'sent';
    await client
      .from('newsletter_campaigns')
      .update({
        status: finalStatus,
        total_sent: totalSent,
        total_failed: totalFailed,
        sent_at: new Date().toISOString(),
      })
      .eq('id', campaignId);

    this.logger.log(
      `Campaign ${campaignId} sent: ${totalSent} sent, ${totalFailed} failed out of ${totalRecipients}`,
    );

    return {
      message: `Campana enviada: ${totalSent} enviados, ${totalFailed} fallidos de ${totalRecipients} suscriptores`,
    };
  }

  /**
   * Build welcome email HTML for new/reactivated subscribers.
   */
  private buildWelcomeEmail(fullName?: string): string {
    const name = fullName ? `, ${fullName}` : '';
    return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Bienvenido a Marta Subliarte</title>
</head>
<body style="margin:0;padding:0;background:#fff8f5;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#fff8f5;padding:40px 20px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.06);">
          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#f43f5e 0%,#e11d48 100%);padding:36px 40px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:26px;font-weight:700;letter-spacing:-0.5px;">Marta Subliarte</h1>
              <p style="margin:6px 0 0;color:rgba(255,255,255,0.85);font-size:14px;">Regalos personalizados con alma</p>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:40px 40px 32px;">
              <h2 style="margin:0 0 12px;color:#1e293b;font-size:22px;font-weight:700;">¡Gracias por suscribirte${name}! 🎉</h2>
              <p style="margin:0 0 20px;color:#475569;font-size:15px;line-height:1.7;">
                Ya eres parte de nuestra comunidad. A partir de ahora recibirás:
              </p>
              <ul style="margin:0 0 24px;padding:0 0 0 20px;color:#475569;font-size:15px;line-height:2;">
                <li>Novedades de nuevos productos y colecciones</li>
                <li>Descuentos y ofertas exclusivas para suscriptores</li>
                <li>Inspiración para regalos personalizados</li>
              </ul>
              <table cellpadding="0" cellspacing="0" style="margin:0 0 32px;">
                <tr>
                  <td style="background:linear-gradient(135deg,#f43f5e 0%,#e11d48 100%);border-radius:8px;">
                    <a href="https://martasubliarte.com" style="display:inline-block;padding:14px 32px;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;letter-spacing:0.02em;">Ver el catálogo</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0;color:#94a3b8;font-size:13px;line-height:1.6;">
                Si no te suscribiste vos, podés ignorar este email. Para darte de baja en cualquier momento, visitá <a href="https://martasubliarte.com" style="color:#f43f5e;text-decoration:none;">martasubliarte.com</a>.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background:#f8fafc;padding:20px 40px;text-align:center;border-top:1px solid #f1f5f9;">
              <p style="margin:0;color:#94a3b8;font-size:12px;">© 2026 Marta Subliarte · Todos los derechos reservados</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  }

  /**
   * Render the final HTML for a campaign preview (content + signature + brand template).
   * Stateless — takes content directly, no DB lookup required.
   */
  previewCampaignHtml(htmlContent: string, signature?: string | null): string {
    const html = buildCampaignEmail(htmlContent, signature);
    // Strip script tags — email clients don't support JS, and avoids browser
    // sandbox "Blocked script execution" warnings in the preview iframe.
    return html.replace(
      /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
      '',
    );
  }

  /**
   * Get campaign stats.
   */
  async getCampaignStats(campaignId: string): Promise<CampaignStats> {
    const client = this.supabaseService.getAdminClient();

    const { data: campaign, error } = await client
      .from('newsletter_campaigns')
      .select('total_recipients, total_sent, total_failed, status')
      .eq('id', campaignId)
      .single();

    if (error || !campaign)
      throw new NotFoundException('Campana no encontrada');

    const typed = campaign as DbNewsletterCampaign;
    return {
      totalRecipients: typed.total_recipients,
      totalSent: typed.total_sent,
      totalFailed: typed.total_failed,
      status: typed.status,
    };
  }
}
