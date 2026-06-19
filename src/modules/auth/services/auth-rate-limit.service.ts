import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SessionStoreService } from '../../../common/session-store/session-store.service';
import { SupabaseService } from '../../../common/supabase/supabase.service';

/**
 * Rate limiting for login attempts.
 * - Checks if a user is locked out before authentication
 * - Records failed attempts in the session store (short-lived, for lockout)
 * - Records ALL attempts (success + failure) in the database (audit trail)
 * - Clears attempts on successful login
 */
@Injectable()
export class AuthRateLimitService {
  private readonly MAX_LOGIN_ATTEMPTS = 5;
  private readonly LOCKOUT_MINUTES = 15;

  constructor(
    @InjectPinoLogger(AuthRateLimitService.name)
    private readonly logger: PinoLogger,
    private readonly sessionStore: SessionStoreService,
    private readonly supabaseService: SupabaseService,
  ) {}

  async checkLoginAttempts(email: string): Promise<void> {
    const key = `login_attempts:${email}`;
    const record = await this.sessionStore.get<{ count: number }>(key);

    if (record && record.count >= this.MAX_LOGIN_ATTEMPTS) {
      throw new HttpException(
        `Cuenta bloqueada temporalmente. Intentá de nuevo en ${this.LOCKOUT_MINUTES} minutos`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async recordFailedAttempt(email: string): Promise<void> {
    const key = `login_attempts:${email}`;
    const existing = await this.sessionStore.get<{ count: number }>(key);
    const count = (existing?.count ?? 0) + 1;

    await this.sessionStore.set(
      key,
      { count },
      this.LOCKOUT_MINUTES * 60, // ttlSeconds
    );
  }

  async clearLoginAttempts(email: string): Promise<void> {
    const key = `login_attempts:${email}`;
    await this.sessionStore.delete(key);
  }

  /**
   * Persists login attempt to the database for audit trail.
   * Non-blocking by design — logged but never throws.
   */
  async recordLoginAttemptToDb(
    email: string,
    success: boolean,
    ip?: string,
    userAgent?: string,
  ): Promise<void> {
    try {
      const adminClient = this.supabaseService.getAdminClient();
      await adminClient.from('login_attempts').insert({
        email,
        success,
        ip_address: ip ?? null,
        user_agent: userAgent ?? null,
      });
    } catch (e) {
      this.logger.error(
        `login_attempts insert failed: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
}
