import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly supabaseService: SupabaseService) {}
  async log(
    userId: string,
    action: string,
    entity: string,
    entityId: string,
    oldData?: Record<string, unknown>,
    newData?: Record<string, unknown>,
  ): Promise<void> {
    const client = this.supabaseService.getAdminClient();

    const { error } = await client.from('audit_logs').insert({
      user_id: userId,
      action,
      entity_type: entity,
      entity_id: entityId,
      old_data: oldData as Record<string, unknown>,
      new_data: newData as Record<string, unknown>,
    });

    if (error) {
      this.logger.error(`Audit log failed: ${error.message}`);
    }
  }
}
