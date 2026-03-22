import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService {
  private readonly logger = new Logger(SupabaseService.name);
  private clientInstance: SupabaseClient;

  constructor(private readonly configService: ConfigService) {}

  /**
   * Returns a Supabase admin client that ALWAYS uses the service_role key.
   * persistSession: false prevents auth operations (signIn, signUp) from
   * mutating the client's internal session state — which would cause
   * subsequent DB queries to use a user token instead of service_role.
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

    this.logger.log(
      'Supabase Admin Client Initialized (service_role, no session persistence)',
    );
    return this.clientInstance;
  }
}
