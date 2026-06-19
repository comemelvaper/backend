import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SupabaseService } from '../supabase/supabase.service';
import { ISessionStoreService } from './interfaces/session-store.interfaces';

@Injectable()
export class SessionStoreService implements ISessionStoreService {
  constructor(
    @InjectPinoLogger(SessionStoreService.name)
    private readonly logger: PinoLogger,
    private readonly supabase: SupabaseService,
  ) {}

  /**
   * Stores a value in the temp_sessions table with a TTL.
   * @param key Unique key for the session.
   * @param value JSON-serializable value.
   * @param ttlSeconds Seconds until the entry expires.
   */
  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

    const { error } = await this.supabase
      .getAdminClient()
      .from('temp_sessions')
      .upsert(
        {
          key,
          value: value as unknown, // Supabase SDK handles JSONB correctly
          expires_at: expiresAt,
        },
        { onConflict: 'key' },
      );

    if (error) {
      this.logger.error(`Error setting session for key ${key}: ${error.message}`);
      throw new Error(`SessionStore error: ${error.message}`);
    }
  }

  /**
   * Retrieves a value from the temp_sessions table if it hasn't expired.
   * @param key Unique key for the session.
   * @returns The value or null if not found or expired.
   */
  async get<T>(key: string): Promise<T | null> {
    const now = new Date().toISOString();

    const { data, error } = await this.supabase
      .getAdminClient()
      .from('temp_sessions')
      .select('value')
      .eq('key', key)
      .gt('expires_at', now)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error getting session for key ${key}: ${error.message}`);
      return null;
    }

    return (data?.value as T) || null;
  }

  /**
   * Deletes a session entry by key.
   * @param key Unique key for the session.
   */
  async delete(key: string): Promise<void> {
    const { error } = await this.supabase
      .getAdminClient()
      .from('temp_sessions')
      .delete()
      .eq('key', key);

    if (error) {
      this.logger.error(`Error deleting session for key ${key}: ${error.message}`);
    }
  }

  /**
   * Periodic cleanup of expired sessions.
   * Runs every 10 minutes.
   */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async cleanup(): Promise<number> {
    const now = new Date().toISOString();

    const { error, count } = await this.supabase
      .getAdminClient()
      .from('temp_sessions')
      .delete({ count: 'exact' })
      .lt('expires_at', now);

    if (error) {
      this.logger.error(`Error during session cleanup: ${error.message}`);
      return 0;
    }

    const deletedCount = count || 0;
    if (deletedCount > 0) {
      this.logger.info(`Cleanup: Deleted ${deletedCount} expired sessions.`);
    }

    return deletedCount;
  }
}
