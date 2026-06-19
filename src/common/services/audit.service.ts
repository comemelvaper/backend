import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class AuditService {
  constructor(
    @InjectPinoLogger(AuditService.name)
    private readonly logger: PinoLogger,
    private readonly supabaseService: SupabaseService,
  ) {}
  async log(
    userId: string | null | undefined,
    action: string,
    entity: string,
    entityId: string,
    oldData?: Record<string, unknown>,
    newData?: Record<string, unknown>,
  ): Promise<void> {
    // UUID v4 validation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!userId || !uuidRegex.test(userId)) {
      this.logger.debug(`AuditService: skipping log for invalid userId: ${userId}`);
      return;
    }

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
