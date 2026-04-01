import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService {
  private readonly logger = new Logger(SupabaseService.name);
  private readonly clientInstance: SupabaseClient;
  private readonly adminClientInstance: SupabaseClient;

  constructor(private readonly configService: ConfigService) {
    const url = this.configService.get<string>('SUPABASE_URL', '');
    const key = this.configService.get<string>('SUPABASE_KEY', '');
    const serviceRoleKey = this.configService.get<string>(
      'SUPABASE_SERVICE_ROLE_KEY',
      '',
    );

    if (!url || !key || !serviceRoleKey) {
      this.logger.error(
        'Missing SUPABASE_URL, SUPABASE_KEY, or SUPABASE_SERVICE_ROLE_KEY — Supabase clients will not work',
      );
    }

    const authOpts = { autoRefreshToken: false, persistSession: false };

    this.clientInstance = createClient(
      url || 'https://placeholder.supabase.co',
      key || 'placeholder',
      { auth: authOpts },
    );
    this.adminClientInstance = createClient(
      url || 'https://placeholder.supabase.co',
      serviceRoleKey || 'placeholder',
      { auth: authOpts },
    );

    if (url && key && serviceRoleKey) {
      this.logger.log('Supabase clients initialized (anon + service_role)');
    }
  }

  getClient(): SupabaseClient {
    return this.clientInstance;
  }

  getAdminClient(): SupabaseClient {
    return this.adminClientInstance;
  }
}
