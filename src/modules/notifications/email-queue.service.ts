import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { Resend } from 'resend';

@Injectable()
export class EmailQueueService {
  private readonly logger = new Logger(EmailQueueService.name);
  private readonly MAX_RETRIES = 5;
  private resend: Resend | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly supabaseService: SupabaseService,
  ) {
    const apiKey = this.configService.get<string>('RESEND_API_KEY');
    if (apiKey && !apiKey.includes('PLACEHOLDER')) {
      this.resend = new Resend(apiKey);
    } else {
      this.logger.warn(
        'RESEND_API_KEY not configured — email sending disabled',
      );
    }
  }

  /**
   * Enqueue an email for reliable delivery.
   */
  async enqueue(toEmail: string, subject: string, html: string): Promise<void> {
    const adminClient = this.supabaseService.getAdminClient();
    const { error } = await adminClient.from('email_queue').insert({
      to_email: toEmail,
      subject,
      html,
      status: 'pending',
    });
    if (error) {
      this.logger.error(
        `Failed to enqueue email to ${toEmail}: ${error.message}`,
      );
    }
  }

  /**
   * Send an email directly (bypassing the queue) with optional binary attachments.
   * Use for critical one-time actions like budget finalization where attachments are needed.
   */
  async sendDirectWithAttachment(
    toEmail: string,
    subject: string,
    html: string,
    attachments: { filename: string; content: Buffer }[],
  ): Promise<void> {
    if (!this.resend) {
      this.logger.warn(
        `Resend not configured — skipping direct email to ${toEmail}`,
      );
      return;
    }

    const fromEmail =
      this.configService.get<string>('RESEND_FROM_EMAIL') ??
      'no-reply@martasubliarte.com';

    const { error: sendError } = await this.resend.emails.send({
      from: `Marta Subliarte <${fromEmail}>`,
      to: [toEmail],
      subject,
      html,
      attachments,
    });

    if (sendError) {
      this.logger.error(
        `Direct email to ${toEmail} failed: ${sendError.message}`,
      );
      throw new Error(sendError.message);
    }

    this.logger.log(`Direct email sent to ${toEmail}: ${subject}`);
  }

  /**
   * Process pending emails every 5 minutes.
   */
  @Cron('*/5 * * * *')
  async processQueue(): Promise<void> {
    const adminClient = this.supabaseService.getAdminClient();

    // Fetch pending and retryable emails
    const { data: emails, error } = await adminClient
      .from('email_queue')
      .select('*')
      .in('status', ['pending', 'failed'])
      .lte('next_retry_at', new Date().toISOString())
      .lt('retry_count', this.MAX_RETRIES)
      .order('created_at', { ascending: true })
      .limit(10);

    if (error || !emails || emails.length === 0) return;
    if (!this.resend) return;

    for (const email of emails) {
      try {
        const fromEmail =
          this.configService.get<string>('RESEND_FROM_EMAIL') ??
          'no-reply@martasubliarte.com';
        const { error: sendError } = await this.resend.emails.send({
          from: `Marta Subliarte <${fromEmail}>`,
          to: [email.to_email],
          subject: email.subject,
          html: email.html,
        });

        if (sendError) throw new Error(sendError.message);

        await adminClient
          .from('email_queue')
          .update({ status: 'sent', sent_at: new Date().toISOString() })
          .eq('id', email.id);

        this.logger.log(`Email sent to ${email.to_email}: ${email.subject}`);
      } catch (err) {
        const retryCount = (email.retry_count ?? 0) + 1;
        const errMsg = err instanceof Error ? err.message : 'Unknown error';
        const backoffMs = Math.pow(5, retryCount) * 60 * 1000;
        const nextRetry = new Date(Date.now() + backoffMs).toISOString();

        const newStatus =
          retryCount >= this.MAX_RETRIES ? 'dead_letter' : 'failed';

        await adminClient
          .from('email_queue')
          .update({
            status: newStatus,
            retry_count: retryCount,
            error: errMsg,
            next_retry_at: nextRetry,
          })
          .eq('id', email.id);

        if (newStatus === 'dead_letter') {
          this.logger.error(
            `Email to ${email.to_email} moved to dead_letter after ${retryCount} attempts: ${errMsg}`,
          );
        } else {
          this.logger.warn(
            `Email to ${email.to_email} failed (attempt ${retryCount}/${this.MAX_RETRIES}): ${errMsg}`,
          );
        }
      }
    }
  }
}
