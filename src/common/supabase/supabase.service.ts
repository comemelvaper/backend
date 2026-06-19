import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService {
  private readonly clientInstance: SupabaseClient;
  private readonly adminClientInstance: SupabaseClient;

  constructor(
    @InjectPinoLogger(SupabaseService.name)
    private readonly logger: PinoLogger,
    private readonly configService: ConfigService,
  ) {
    const url = this.configService.get<string>('SUPABASE_URL', '');
    // Prefer SUPABASE_ANON_KEY (new canonical name). Fallback to SUPABASE_KEY for
    // backward compatibility with existing Railway/Vercel env vars until migration completes.
    const anonKey =
      this.configService.get<string>('SUPABASE_ANON_KEY', '') ||
      this.configService.get<string>('SUPABASE_KEY', '');
    const serviceRoleKey = this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY', '');

    if (!url || !anonKey || !serviceRoleKey) {
      this.logger.error(
        'Missing SUPABASE_URL, SUPABASE_ANON_KEY (or legacy SUPABASE_KEY), or SUPABASE_SERVICE_ROLE_KEY — Supabase clients will not work',
      );
    }

    const authOpts = { autoRefreshToken: false, persistSession: false };

    this.clientInstance = createClient(
      url || 'https://placeholder.supabase.co',
      anonKey || 'placeholder',
      { auth: authOpts },
    );
    this.adminClientInstance = createClient(
      url || 'https://placeholder.supabase.co',
      serviceRoleKey || 'placeholder',
      { auth: authOpts },
    );

    if (url && anonKey && serviceRoleKey) {
      this.logger.info('Supabase clients initialized (anon + service_role)');
    }
  }

  getClient(): SupabaseClient {
    return this.clientInstance;
  }

  getAdminClient(): SupabaseClient {
    return this.adminClientInstance;
  }
}
