import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { DbSiteConfig } from '../../common/interfaces/database.interfaces';

interface CacheEntry {
  value: string | null;
  cachedAt: number;
}

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

@Injectable()
export class SiteConfigService {
  private readonly logger = new Logger(SiteConfigService.name);
  private cache = new Map<string, CacheEntry>();
  private allConfigCache: { data: DbSiteConfig[]; cachedAt: number } | null =
    null;

  constructor(private readonly supabase: SupabaseService) {}

  async getAllConfig(): Promise<DbSiteConfig[]> {
    if (
      this.allConfigCache &&
      Date.now() - this.allConfigCache.cachedAt < CACHE_TTL_MS
    ) {
      return this.allConfigCache.data;
    }

    try {
      const client = this.supabase.getAdminClient();
      const { data, error } = await client
        .from('site_config')
        .select('key, value, updated_at');

      if (error) {
        this.logger.warn(`Error al obtener configuración: ${error.message}`);
        return [];
      }

      const result = (data ?? []) as DbSiteConfig[];
      this.allConfigCache = { data: result, cachedAt: Date.now() };

      // Also populate individual key cache
      for (const item of result) {
        this.cache.set(item.key, { value: item.value, cachedAt: Date.now() });
      }

      return result;
    } catch (err: unknown) {
      this.logger.warn(
        `Unexpected error getting all config: ${(err as Error).message}`,
      );
      return [];
    }
  }

  async getConfig(key: string): Promise<string | null> {
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
      return cached.value;
    }

    try {
      const client = this.supabase.getAdminClient();
      const { data, error } = await client
        .from('site_config')
        .select('value')
        .eq('key', key)
        .maybeSingle();

      if (error) {
        this.logger.warn(
          `Error al obtener configuración (${key}): ${error.message}`,
        );
        return null;
      }

      const value = data?.value ?? null;
      this.cache.set(key, { value, cachedAt: Date.now() });
      return value;
    } catch (err: unknown) {
      this.logger.warn(
        `Unexpected error getting config (${key}): ${(err as Error).message}`,
      );
      return null;
    }
  }

  async setConfig(key: string, value: string): Promise<DbSiteConfig> {
    try {
      const client = this.supabase.getAdminClient();
      const { data, error } = await client
        .from('site_config')
        .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
        .select('key, value, updated_at')
        .single();

      if (error) {
        this.logger.error(`Error upserting config (${key}): ${error.message}`);
        throw error;
      }

      this.invalidateCache(key);
      return data as DbSiteConfig;
    } catch (err: unknown) {
      this.logger.error(`Unexpected error setting config (${key}): ${(err as Error).message}`);
      throw err;
    }
  }

  async deleteConfig(key: string): Promise<void> {
    try {
      const client = this.supabase.getAdminClient();
      const { error } = await client
        .from('site_config')
        .delete()
        .eq('key', key);

      if (error) {
        this.logger.error(`Error deleting config (${key}): ${error.message}`);
        throw error;
      }

      this.invalidateCache(key);
    } catch (err: unknown) {
      this.logger.error(`Unexpected error deleting config (${key}): ${(err as Error).message}`);
      throw err;
    }
  }

  /**
   * Invalidate cache for a specific key (call after updates).
   */
  invalidateCache(key: string): void {
    this.cache.delete(key);
    this.allConfigCache = null;
  }

  /**
   * Invalidate all cached config entries.
   */
  invalidateAllCache(): void {
    this.cache.clear();
    this.allConfigCache = null;
  }
}
