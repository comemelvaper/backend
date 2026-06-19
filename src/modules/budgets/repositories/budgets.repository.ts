import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SupabaseService } from '../../../common/supabase/supabase.service';
import { DbDesignProposal } from '../../../common/interfaces/database.interfaces';
import { Messages } from '../../../common/constants/messages';
import { BudgetDetails } from '../interfaces/budget-details.interface';

export interface ProposalWithProfile extends DbDesignProposal {
  profiles: {
    email: string;
    full_name: string;
    phone?: string;
  } | null;
  guest_email: string | null;
  guest_name: string | null;
}

@Injectable()
export class BudgetsRepository {
  constructor(
    @InjectPinoLogger(BudgetsRepository.name)
    private readonly logger: PinoLogger,
    private readonly supabaseService: SupabaseService,
  ) {}

  async findByIdWithProfile(id: string, userId?: string): Promise<ProposalWithProfile> {
    const client = this.supabaseService.getAdminClient();
    let query = client
      .from('design_proposals')
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, phone, guest_email, guest_name, images_urls, type, created_at, updated_at, profiles(email, full_name)',
      )
      .eq('id', id);

    if (userId) {
      query = query.eq('user_id', userId);
    }

    const { data, error } = await query.single();

    if (error || !data) {
      throw new NotFoundException(Messages.Budgets.NOT_FOUND);
    }

    return data as unknown as ProposalWithProfile;
  }

  async updateStatus(id: string, status: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    const { error } = await client.from('design_proposals').update({ status }).eq('id', id);
    if (error) {
      this.logger.error(`Error updating budget status: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudo actualizar el estado del presupuesto. Intentá de nuevo.',
      );
    }
  }

  async updatePaymentIntent(id: string, paymentIntentId: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    await client
      .from('design_proposals')
      .update({ payment_intent_id: paymentIntentId })
      .eq('id', id);
  }

  async updatePdfUrl(id: string, clientPdfUrl: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    await client.from('design_proposals').update({ client_pdf_url: clientPdfUrl }).eq('id', id);
  }

  async updateBudget(id: string, updateData: Partial<DbDesignProposal>): Promise<DbDesignProposal> {
    const client = this.supabaseService.getAdminClient();

    // Data Integrity Guard: Si estamos actualizando proposed_details, verificamos que no estemos
    // borrando accidentalmente todos los items de un presupuesto que ya los tenía.
    if (updateData.proposed_details) {
      const { data: current } = await client
        .from('design_proposals')
        .select('proposed_details')
        .eq('id', id)
        .single();

      const currentDetails = current?.proposed_details as unknown as BudgetDetails;
      const newDetails = updateData.proposed_details as unknown as BudgetDetails;

      if (
        currentDetails?.items?.length > 0 &&
        (!newDetails?.items || newDetails.items.length === 0)
      ) {
        this.logger.warn(
          `PROTECCIÓN ACTIVADA: Intento de actualizar presupuesto ${id} con 0 items cuando tenía ${currentDetails.items.length}. Operación abortada.`,
        );
        throw new InternalServerErrorException(
          'Error de integridad: No se permite vaciar los productos de un presupuesto existente.',
        );
      }
    }

    const { data: updated, error } = await client
      .from('design_proposals')
      .update(updateData)
      .eq('id', id)
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, phone, guest_email, guest_name, images_urls, type, created_at, updated_at',
      )
      .single();

    if (error) {
      this.logger.error(`Error updating budget: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudo actualizar el presupuesto. Intentá de nuevo.',
      );
    }

    return updated as DbDesignProposal;
  }

  async createProposal(insertData: Partial<DbDesignProposal>): Promise<DbDesignProposal> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('design_proposals')
      .insert(insertData)
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, phone, guest_email, guest_name, images_urls, type, created_at, updated_at, profiles(email, full_name)',
      )
      .single();

    if (error) {
      this.logger.error(`Error creating proposal: ${error.message}`);
      throw new InternalServerErrorException(
        'No se pudo enviar tu solicitud de presupuesto. Intentá de nuevo.',
      );
    }

    return data as unknown as DbDesignProposal;
  }

  async deleteBudget(id: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    const { error } = await client.from('design_proposals').delete().eq('id', id);

    if (error) {
      this.logger.error(`Error deleting budget ${id}: ${error.message}`);
      throw new InternalServerErrorException('Error al eliminar el presupuesto.');
    }
  }

  async getUserIdByEmail(email: string): Promise<string | undefined> {
    const client = this.supabaseService.getAdminClient();
    const { data: users } = await client.rpc('get_user_by_email', { email_input: email });
    let userId = users?.[0]?.id;
    if (!userId) {
      const { data: profileData } = await client
        .from('profiles')
        .select('id')
        .eq('email', email)
        .single();
      userId = profileData?.id;
    }
    return userId;
  }
}
