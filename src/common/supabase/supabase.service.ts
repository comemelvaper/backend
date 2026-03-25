import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService {
  private readonly logger = new Logger(SupabaseService.name);
  private clientInstance: SupabaseClient;
  private adminClientInstance: SupabaseClient;

  constructor(private readonly configService: ConfigService) {}

  /**
   * Returns a Supabase client using the anon/public key.
   * Subject to RLS policies. Use for public/authenticated reads.
   */
  getClient(): SupabaseClient {
    if (this.clientInstance) return this.clientInstance;

    this.clientInstance = createClient(
      this.configService.get<string>('SUPABASE_URL', ''),
      this.configService.get<string>('SUPABASE_KEY', ''),
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );

    this.logger.log('Supabase Client Initialized (anon/public key)');
    return this.clientInstance;
  }

  /**
   * Returns a Supabase admin client using the service_role key.
   * Bypasses ALL RLS policies. Use ONLY for server-side admin mutations
   * (INSERT, UPDATE, DELETE) that must not be restricted by RLS.
   * persistSession: false prevents auth state mutation between requests.
   */
  getAdminClient(): SupabaseClient {
    if (this.adminClientInstance) return this.adminClientInstance;

    this.adminClientInstance = createClient(
      this.configService.get<string>('SUPABASE_URL', ''),
      this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY', ''),
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );

    this.logger.log(
      'Supabase Admin Client Initialized (service_role, RLS bypass)',
    );
    return this.adminClientInstance;
  }
}
