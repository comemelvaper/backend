import { Module, Global } from '@nestjs/common';
import { SupabaseService } from './supabase.service';
import { AuditService } from '../services/audit.service';

@Global()
@Module({
  providers: [SupabaseService, AuditService],
  exports: [SupabaseService, AuditService],
})
export class SupabaseModule {}
