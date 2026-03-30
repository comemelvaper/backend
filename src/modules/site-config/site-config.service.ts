import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { DbSiteConfig } from '../../common/interfaces/database.interfaces';

@Injectable()
export class SiteConfigService {
  constructor(private readonly supabase: SupabaseService) {}

  async getAllConfig(): Promise<DbSiteConfig[]> {
    const client = this.supabase.getAdminClient();
    const { data, error } = await client
      .from('site_config')
      .select('key, value, updated_at');

    if (error) {
      throw new InternalServerErrorException(
        `Error al obtener configuración: ${error.message}`,
      );
    }

    return (data ?? []) as DbSiteConfig[];
  }

  async getConfig(key: string): Promise<string | null> {
    const client = this.supabase.getAdminClient();
    const { data, error } = await client
      .from('site_config')
      .select('value')
      .eq('key', key)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new InternalServerErrorException(
        `Error al obtener configuración (${key}): ${error.message}`,
      );
    }

    return data?.value || null;
  }
}
