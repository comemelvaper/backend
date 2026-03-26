import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { Resend } from 'resend';

@Injectable()
export class EmailQueueService {
  private readonly logger = new Logger(EmailQueueService.name);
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
      .lt('retry_count', 3)
      .order('created_at', { ascending: true })
      .limit(10);

    if (error || !emails || emails.length === 0) return;
    if (!this.resend) return;

    for (const email of emails) {
      try {
        const { error: sendError } = await this.resend.emails.send({
          from: 'Marta Subliarte <martasubliarte@martasubliarte.com>',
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
        const nextRetry = new Date(
          Date.now() + retryCount * 60000,
        ).toISOString();

        await adminClient
          .from('email_queue')
          .update({
            status: 'failed',
            retry_count: retryCount,
            error: err instanceof Error ? err.message : 'Unknown error',
            next_retry_at: nextRetry,
          })
          .eq('id', email.id);

        this.logger.warn(
          `Email to ${email.to_email} failed (attempt ${retryCount}): ${err instanceof Error ? err.message : 'Unknown'}`,
        );
      }
    }
  }
}
