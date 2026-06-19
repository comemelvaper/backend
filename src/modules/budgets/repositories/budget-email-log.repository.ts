import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SupabaseService } from '../../../common/supabase/supabase.service';

export type BudgetEmailLogStatus = 'sent' | 'failed';

export interface BudgetEmailLogEntry {
  id: string;
  budget_id: string;
  to_email: string;
  subject: string;
  status: BudgetEmailLogStatus;
  error_message: string | null;
  sent_at: string;
  created_at: string;
}

export interface CreateBudgetEmailLogInput {
  budget_id: string;
  to_email: string;
  subject: string;
  status: BudgetEmailLogStatus;
  error_message?: string | null;
}

@Injectable()
export class BudgetEmailLogRepository {
  constructor(
    @InjectPinoLogger(BudgetEmailLogRepository.name)
    private readonly logger: PinoLogger,
    private readonly supabaseService: SupabaseService,
  ) {}

  async create(input: CreateBudgetEmailLogInput): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    const { error } = await client.from('budget_email_log').insert({
      budget_id: input.budget_id,
      to_email: input.to_email,
      subject: input.subject,
      status: input.status,
      error_message: input.error_message ?? null,
    });

    if (error) {
      // Logging but NOT rethrowing — email log is an audit trail and should
      // never break the user flow. If Supabase is degraded, we still want the
      // email to be considered "sent" from the client perspective.
      this.logger.error(`Error inserting budget_email_log: ${error.message}`);
    }
  }

  async findByBudgetId(budgetId: string): Promise<BudgetEmailLogEntry[]> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('budget_email_log')
      .select('id, budget_id, to_email, subject, status, error_message, sent_at, created_at')
      .eq('budget_id', budgetId)
      .order('sent_at', { ascending: false });

    if (error) {
      this.logger.error(`Error fetching budget_email_log for ${budgetId}: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudo obtener el histórico de emails del presupuesto.',
      );
    }

    return (data ?? []) as BudgetEmailLogEntry[];
  }
}
