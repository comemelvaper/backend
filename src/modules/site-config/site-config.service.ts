import {
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { DbSiteConfig } from '../../common/interfaces/database.interfaces';

interface CacheEntry {
  value: string | null;
  cachedAt: number;
}

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

@Injectable()
export class SiteConfigService implements OnModuleInit {
  private readonly logger = new Logger(SiteConfigService.name);
  private cache = new Map<string, CacheEntry>();
  private allConfigCache: { data: DbSiteConfig[]; cachedAt: number } | null =
    null;

  constructor(private readonly supabase: SupabaseService) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.getAllConfig();
      this.logger.log('SiteConfig cache pre-warmed on startup');
    } catch {
      this.logger.warn('SiteConfig pre-warm failed — will load on demand');
    }
  }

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

  async getConfigBatch(keys: string[]): Promise<Record<string, string | null>> {
    if (!keys.length) return {};

    // Check which keys are already warm in the individual-key cache
    const result: Record<string, string | null> = {};
    const missing: string[] = [];

    for (const key of keys) {
      const cached = this.cache.get(key);
      if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
        result[key] = cached.value;
      } else {
        missing.push(key);
      }
    }

    if (!missing.length) return result;

    try {
      const client = this.supabase.getAdminClient();
      const { data, error } = await client
        .from('site_config')
        .select('key, value')
        .in('key', missing);

      if (error) {
        this.logger.warn(`Error en getConfigBatch: ${error.message}`);
        // Fill missing keys with null so callers always get a complete map
        for (const key of missing) result[key] = null;
        return result;
      }

      const now = Date.now();
      const found = new Set<string>();

      for (const row of data ?? []) {
        result[row.key] = row.value ?? null;
        this.cache.set(row.key, { value: row.value ?? null, cachedAt: now });
        found.add(row.key);
      }

      // Keys not returned by Supabase don't exist — cache as null
      for (const key of missing) {
        if (!found.has(key)) {
          result[key] = null;
          this.cache.set(key, { value: null, cachedAt: now });
        }
      }
    } catch (err: unknown) {
      this.logger.warn(
        `Unexpected error in getConfigBatch: ${(err as Error).message}`,
      );
      for (const key of missing) result[key] = null;
    }

    return result;
  }

  async setConfig(key: string, value: string): Promise<DbSiteConfig> {
    try {
      const client = this.supabase.getAdminClient();
      const { data, error } = await client
        .from('site_config')
        .upsert(
          { key, value, updated_at: new Date().toISOString() },
          { onConflict: 'key' },
        )
        .select('key, value, updated_at')
        .single();

      if (error) {
        this.logger.error(`Error upserting config (${key}): ${error.message}`);
        throw new InternalServerErrorException(
          `Error al guardar configuración: ${error.message}`,
        );
      }

      this.invalidateCache(key);
      return data as DbSiteConfig;
    } catch (err: unknown) {
      if (err instanceof InternalServerErrorException) throw err;
      this.logger.error(
        `Unexpected error setting config (${key}): ${(err as Error).message}`,
      );
      throw new InternalServerErrorException(
        'Error inesperado al guardar configuración',
      );
    }
  }

  async setConfigBatch(entries: Record<string, string>): Promise<number> {
    const rows = Object.entries(entries).map(([key, value]) => ({
      key,
      value,
      updated_at: new Date().toISOString(),
    }));

    if (!rows.length) return 0;

    try {
      const client = this.supabase.getAdminClient();
      const { error } = await client
        .from('site_config')
        .upsert(rows, { onConflict: 'key' });

      if (error) {
        this.logger.error(`Error in setConfigBatch: ${error.message}`);
        throw new InternalServerErrorException(
          `Error al guardar configuraciones: ${error.message}`,
        );
      }

      // Invalidate cache for all updated keys
      for (const { key } of rows) {
        this.cache.delete(key);
      }
      this.allConfigCache = null;

      return rows.length;
    } catch (err: unknown) {
      if (err instanceof InternalServerErrorException) throw err;
      this.logger.error(
        `Unexpected error in setConfigBatch: ${(err as Error).message}`,
      );
      throw new InternalServerErrorException(
        'Error inesperado al guardar configuraciones',
      );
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
        throw new InternalServerErrorException(
          `Error al eliminar configuración: ${error.message}`,
        );
      }

      this.invalidateCache(key);
    } catch (err: unknown) {
      if (err instanceof InternalServerErrorException) throw err;
      this.logger.error(
        `Unexpected error deleting config (${key}): ${(err as Error).message}`,
      );
      throw new InternalServerErrorException(
        'Error inesperado al eliminar configuración',
      );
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
