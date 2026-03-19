import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  async log(
    userId: string,
    action: string,
    entityType: string,
    entityId: string,
    oldData?: Record<string, any>,
    newData?: Record<string, any>,
  ): Promise<void> {
    const client = this.supabaseService.getClient();
    const { error } = await client.from('audit_logs').insert({
      user_id: userId,
      action,
      entity_type: entityType,
      entity_id: entityId,
      old_data: oldData ?? null,
      new_data: newData ?? null,
    });

    if (error) {
      this.logger.error(`Audit log failed: ${error.message}`);
    }
  }
}
