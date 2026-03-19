import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';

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

    return {
      message: 'Presupuesto finalizado y cliente notificado',
      url: publicUrl,
    };
  }

  async findAll(): Promise<Record<string, unknown>[]> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('design_proposals')
      .select('*, profiles(full_name, email)')
      .order('created_at', { ascending: false });
    if (error) throw new InternalServerErrorException(error.message);
    return data as Record<string, unknown>[];
  }
}
