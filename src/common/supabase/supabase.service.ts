import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService {
  private readonly logger = new Logger(SupabaseService.name);
  private clientInstance: SupabaseClient;

  constructor(private readonly configService: ConfigService) {}

  getClient(): SupabaseClient {
    if (this.clientInstance) return this.clientInstance;

    this.clientInstance = createClient(
      this.configService.get<string>('SUPABASE_URL', ''),
      this.configService.get<string>('SUPABASE_KEY', ''),
    );

    this.logger.log('Supabase Client Initialized');
    return this.clientInstance;
  }
}
