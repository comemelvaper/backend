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
    this.logger.log(`Enqueuing email to ${toEmail}: ${subject}`);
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
    } else {
      this.logger.log(`Email successfully enqueued for ${toEmail}`);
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

    this.logger.log(`Sending direct email to ${toEmail}: ${subject}...`);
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

    this.logger.log(`Direct email sent successfully to ${toEmail}`);
  }

  /**
   * Process pending emails every minute for faster delivery.
   * First recovers any stuck "processing" emails, then processes the queue.
   */
  @Cron('*/1 * * * *')
  async processQueue(): Promise<void> {
    if (!this.resend) {
      this.logger.warn(
        'EmailQueue: Resend not configured, skipping queue processing',
      );
      return;
    }

    const adminClient = this.supabaseService.getAdminClient();

    // Recover stuck emails: any email in "processing" state for more than 2 minutes
    const stuckThreshold = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const { data: stuckEmails, error: stuckError } = await adminClient
      .from('email_queue')
      .update({
        status: 'pending',
        error: 'Recovered from stuck processing state',
      })
      .eq('status', 'processing')
      .lte('updated_at', stuckThreshold)
      .select('id, to_email');

    if (stuckError) {
      this.logger.error(
        `EmailQueue: Error recovering stuck emails: ${stuckError.message}`,
      );
    } else if (stuckEmails && stuckEmails.length > 0) {
      this.logger.warn(
        `EmailQueue: Recovered ${stuckEmails.length} stuck email(s): ${stuckEmails.map((e) => e.id).join(', ')}`,
      );
    }

    // Fetch pending and retryable emails
    const { data: emails, error } = await adminClient
      .from('email_queue')
      .select(
        'id, to_email, subject, html, status, retry_count, next_retry_at, created_at',
      )
      .in('status', ['pending', 'failed'])
      .lte('next_retry_at', new Date().toISOString())
      .lt('retry_count', this.MAX_RETRIES)
      .order('created_at', { ascending: true })
      .limit(10);

    if (error) {
      this.logger.error(`EmailQueue: Error fetching emails: ${error.message}`);
      return;
    }

    if (!emails || emails.length === 0) return;

    this.logger.log(`EmailQueue: Processing ${emails.length} emails...`);

    for (const email of emails) {
      try {
        const fromEmail =
          this.configService.get<string>('RESEND_FROM_EMAIL') ??
          'no-reply@martasubliarte.com';

        // Atomic check/update: only proceed if we can mark it as 'processing' first
        // This prevents race conditions if multiple instances run simultaneously
        const { data: lock, error: lockError } = await adminClient
          .from('email_queue')
          .update({
            status: 'processing',
            retry_count: (email.retry_count ?? 0) + 1, // Increment early to prevent infinite loops on crash
            error: null, // Clear previous error
          })
          .match({ id: email.id, status: email.status }) // Match original status
          .select();

        if (lockError || !lock || lock.length === 0) {
          this.logger.warn(
            `EmailQueue: Could not lock email ${email.id}, likely already processing`,
          );
          continue;
        }

        this.logger.log(
          `EmailQueue: Sending email ${email.id} to ${email.to_email}: ${email.subject}`,
        );

        const { error: sendError } = await this.resend.emails.send({
          from: `Marta Subliarte <${fromEmail}>`,
          to: [email.to_email],
          subject: email.subject,
          html: email.html,
        });

        if (sendError) {
          this.logger.error(
            `EmailQueue: Resend error for ${email.id}: ${sendError.message}`,
          );
          throw new Error(sendError.message);
        }

        const { error: finalError } = await adminClient
          .from('email_queue')
          .update({
            status: 'sent',
            sent_at: new Date().toISOString(),
            error: null,
          })
          .eq('id', email.id);

        if (finalError) {
          this.logger.error(
            `EmailQueue: Failed to mark email ${email.id} as sent: ${finalError.message}`,
          );
        } else {
          this.logger.log(
            `EmailQueue: Sent successfully to ${email.to_email}: ${email.subject}`,
          );
        }
      } catch (err) {
        const retryCount = (email.retry_count ?? 0) + 1;
        const errMsg = err instanceof Error ? err.message : 'Unknown error';
        const backoffMs = Math.pow(2, retryCount) * 60 * 1000; // 2m, 4m, 8m, 16m, 32m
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
            `EmailQueue: Email ${email.id} to ${email.to_email} dead-lettered after ${retryCount} attempts: ${errMsg}`,
          );
        } else {
          this.logger.warn(
            `EmailQueue: Failed attempt ${retryCount}/${this.MAX_RETRIES} for ${email.id} (${email.to_email}): ${errMsg}`,
          );
        }
      }
    }
  }
}
