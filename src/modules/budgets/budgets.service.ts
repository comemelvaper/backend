import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { AuditService } from '../../common/services/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { PaginationDto, PaginatedResponse } from '../../common/dto/pagination.dto';
import { sanitizeBudget } from '../../common/utils/sanitize-response';

interface BudgetFinalizeResponse {
  message: string;
  url: string;
}

interface ProposalWithProfile {
  profiles: {
    email: string;
    full_name: string;
  };
  title: string;
}

@Injectable()
export class BudgetsService {
  private readonly logger = new Logger(BudgetsService.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Finaliza un presupuesto: Sube PDF, actualiza BBDD y notifica.
   * Diseñado para alta carga mediante procesamiento asíncrono de notificaciones.
   */
  async finalizeBudget(
    proposalId: string,
    file: Express.Multer.File,
  ): Promise<BudgetFinalizeResponse> {
    const client = this.supabaseService.getClient();

    // 1. Generar nombre de archivo único para evitar colisiones
    const fileName = `budget_${proposalId}_${Date.now()}.pdf`;
    const filePath = `finalized/${fileName}`;

    // 2. Subir al Bucket 'budgets'
    const { error: uploadError } = await client.storage
      .from('budgets')
      .upload(filePath, file.buffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadError) {
      this.logger.error(`Error de carga: ${uploadError.message}`);
      throw new InternalServerErrorException('Error al subir el documento PDF');
    }

    // 3. Obtener URL pública y persistir en BBDD
    const {
      data: { publicUrl },
    } = client.storage.from('budgets').getPublicUrl(filePath);

    const { data: proposal, error: dbError } = await client
      .from('design_proposals')
      .update({
        budget_url: publicUrl,
        status: 'prepared',
      })
      .eq('id', proposalId)
      .select('*, profiles(email, full_name)')
      .single();

    if (dbError) throw new InternalServerErrorException(dbError.message);

    const typedProposal = proposal as unknown as ProposalWithProfile;

    // 4. Notificación Profesional (No bloqueante para la respuesta)
    this.notificationsService
      .sendBudgetFinalized(
        typedProposal.profiles.email,
        typedProposal.profiles.full_name,
        typedProposal.title,
        publicUrl,
      )
      .catch((err: Error) =>
        this.logger.error(`Fallo al notificar cliente: ${err.message}`),
      );

    await this.auditService.log('admin', 'budget_finalized', 'design_proposals', proposalId, undefined, { budget_url: publicUrl });

    return {
      message: 'Presupuesto finalizado y cliente notificado',
      url: publicUrl,
    };
  }

  async findAllPaginated(pagination: PaginationDto): Promise<PaginatedResponse<Record<string, unknown>>> {
    const client = this.supabaseService.getClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { count } = await client
      .from('design_proposals')
      .select('*', { count: 'exact', head: true });

    const { data, error } = await client
      .from('design_proposals')
      .select('*, profiles(full_name, email)')
      .order(pagination.sortBy ?? 'created_at', { ascending: pagination.sortOrder === 'asc' })
      .range(from, to);

    if (error) throw new InternalServerErrorException(error.message);

    const total = count ?? 0;
    // Admin: strip user_id (profiles.full_name/email already included) but keep design_file_url
    const sanitizedData = (data ?? []).map(({ user_id, ...rest }: any) => rest);
    return {
      data: sanitizedData as Record<string, unknown>[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async createProposal(
    userId: string,
    title: string,
    description: string,
    productId?: string,
  ): Promise<Record<string, unknown>> {
    const client = this.supabaseService.getClient();

    interface InsertProposalData {
      user_id: string;
      title: string;
      description: string;
      status: string;
      product_id?: string;
    }

    const insertData: InsertProposalData = {
      user_id: userId,
      title,
      description,
      status: 'requested',
    };
    if (productId) insertData.product_id = productId;

    const { data, error } = await client
      .from('design_proposals')
      .insert(insertData as any)
      .select()
      .single();

    if (error) throw new InternalServerErrorException(error.message);
    return sanitizeBudget(data as Record<string, unknown>);
  }
}
