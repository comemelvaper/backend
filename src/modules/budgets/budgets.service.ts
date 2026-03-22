import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { AuditService } from '../../common/services/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';
import { FinalizeBudgetDto } from './dto/finalize-budget.dto';
import { UpdateBudgetDto } from './dto/update-budget.dto';
import { sanitizeBudget } from '../../common/utils/sanitize-response';
import { jsPDF } from 'jspdf';

interface BudgetFinalizeResponse {
  message: string;
  url: string;
}

interface ProposalWithProfile {
  id: string;
  user_id: string;
  title: string;
  description: string;
  status: string;
  final_price?: number;
  admin_notes?: string;
  proposed_details?: any;
  profiles: {
    email: string;
    full_name: string;
  };
}

@Injectable()
export class BudgetsService {
  private readonly logger = new Logger(BudgetsService.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
  ) {}

  private async generateBudgetPdf(
    proposal: ProposalWithProfile,
    details: any,
  ): Promise<string> {
    const client = this.supabaseService.getClient();
    const doc = new jsPDF();
    
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.text('martaDesigns - Presupuesto', 20, 30);

    doc.setFontSize(12);
    doc.setFont('helvetica', 'normal');
    doc.text(`Cliente: ${proposal.profiles?.full_name || 'Cliente'}`, 20, 50);
    doc.text(`Email: ${proposal.profiles?.email || 'N/A'}`, 20, 60);
    doc.text(`Proyecto: ${proposal.title}`, 20, 70);

    doc.setFont('helvetica', 'bold');
    doc.text('Descripción:', 20, 90);
    doc.setFont('helvetica', 'normal');
    const splitDesc = doc.splitTextToSize(proposal.description, 170);
    doc.text(splitDesc, 20, 100);

    let currentY = 110 + splitDesc.length * 7;

    if (details.adminNotes) {
      doc.setFont('helvetica', 'bold');
      doc.text('Notas del Administrador:', 20, currentY);
      doc.setFont('helvetica', 'normal');
      currentY += 10;
      const splitNotes = doc.splitTextToSize(details.adminNotes, 170);
      doc.text(splitNotes, 20, currentY);
      currentY += splitNotes.length * 7 + 5;
    }

    if (details.items && details.items.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.text('Productos Incluidos:', 20, currentY);
      doc.setFont('helvetica', 'normal');
      currentY += 10;
      details.items.forEach((item: any) => {
        doc.text(
          `- ${item.quantity}x ${item.name} (${item.unitPrice} EUR/u)`,
          25,
          currentY,
        );
        currentY += 8;
      });
      currentY += 10;
    }

    const finalPrice = details.finalPrice || proposal.final_price || 0;
    
    if (details.discount && details.discount > 0) {
      doc.setFontSize(12);
      doc.setFont('helvetica', 'normal');
      doc.text(`Descuento aplicado: -${details.discount}%`, 20, currentY);
      currentY += 10;
    }

    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(`Precio Final: ${finalPrice.toFixed(2)} EUR`, 20, currentY + 10);

    const pdfBuffer = doc.output('arraybuffer');
    const fileName = `budget_${proposal.id}_${Date.now()}.pdf`;
    const filePath = `finalized/${fileName}`;

    const { error: uploadError } = await client.storage
      .from('budgets')
      .upload(filePath, pdfBuffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadError) {
      this.logger.error(`Error de carga PDF: ${uploadError.message}`);
      throw new InternalServerErrorException('Error al subir el documento PDF');
    }

    const { data } = client.storage.from('budgets').getPublicUrl(filePath);
    return data.publicUrl;
  }

  async updateBudgetAdmin(id: string, dto: UpdateBudgetDto) {
    const client = this.supabaseService.getClient();

    // 1. Fetch current proposal
    const { data: proposal, error: fetchError } = await client
      .from('design_proposals')
      .select('*, profiles(email, full_name)')
      .eq('id', id)
      .single();

    if (fetchError || !proposal) {
      throw new NotFoundException('Presupuesto no encontrado');
    }

    const typedProposal = proposal as unknown as ProposalWithProfile;

    // 2. Prepare update data
    const updateData: any = {};
    if (dto.finalPrice !== undefined) updateData.final_price = dto.finalPrice;
    if (dto.adminNotes !== undefined) updateData.admin_notes = dto.adminNotes;
    if (dto.status !== undefined) updateData.status = dto.status;
    
    // Store extra fields in proposed_details for V2
    const currentDetails = typedProposal.proposed_details || {};
    updateData.proposed_details = {
      ...currentDetails,
      ...dto,
    };

    // 3. Generate new PDF if price or notes or items changed
    const shouldRegeneratePdf = 
      dto.finalPrice !== undefined || 
      dto.adminNotes !== undefined || 
      dto.items !== undefined;

    let publicUrl = typedProposal.proposed_details?.budget_url || (proposal as any).budget_url;

    if (shouldRegeneratePdf) {
      publicUrl = await this.generateBudgetPdf(typedProposal, {
        ...currentDetails,
        ...dto,
      });
      updateData.budget_url = publicUrl;
      // Also update V2 specific PDF columns
      updateData.admin_pdf_url = publicUrl;
      updateData.client_pdf_url = publicUrl;
    }

    // 4. Update DB
    const { data: updated, error: updateError } = await client
      .from('design_proposals')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (updateError) {
      throw new InternalServerErrorException(updateError.message);
    }

    // 5. Notify Client if status is being updated to something like 'reviewing' or 'completed'
    // or if the budget was updated with a price for the first time.
    if (shouldRegeneratePdf || dto.status) {
      const email = typedProposal.profiles?.email || '';
      const name = typedProposal.profiles?.full_name || 'Cliente';
      
      await this.notificationsService
        .sendBudgetFinalized(email, name, typedProposal.title, publicUrl)
        .catch((err: Error) =>
          this.logger.error(`Fallo al notificar cliente: ${err.message}`),
        );
    }

    await this.auditService.log(
      'admin',
      'budget_updated',
      'design_proposals',
      id,
      undefined,
      updateData,
    );

    return updated;
  }

  async finalizeBudget(
    proposalId: string,
    dto: FinalizeBudgetDto & { budgetUrl?: string },
  ): Promise<BudgetFinalizeResponse> {
    const client = this.supabaseService.getClient();

    // 1. Fetch proposal details
    const { data: proposal, error: dbError } = await client
      .from('design_proposals')
      .select('*, profiles(email, full_name)')
      .eq('id', proposalId)
      .single();

    if (dbError) throw new InternalServerErrorException(dbError.message);
    const typedProposal = proposal as unknown as ProposalWithProfile;

    let publicUrl = dto.budgetUrl;

    // 2. If no budgetUrl provided, generate PDF automatically
    if (!publicUrl) {
      publicUrl = await this.generateBudgetPdf(typedProposal, dto);
    }

    // 3. Update DB
    const { error: updateError } = await client
      .from('design_proposals')
      .update({
        budget_url: publicUrl,
        admin_pdf_url: publicUrl,
        client_pdf_url: publicUrl,
        status: 'reviewing', // V2 status
        final_price: dto.finalPrice,
        proposed_details: dto,
      })
      .eq('id', proposalId);

    if (updateError)
      throw new InternalServerErrorException(updateError.message);

    // 4. Notify Client and Admin
    const email = typedProposal.profiles?.email || '';
    const name = typedProposal.profiles?.full_name || 'Cliente';

    // To Client
    this.notificationsService
      .sendBudgetFinalized(email, name, typedProposal.title, publicUrl)
      .catch((err: Error) =>
        this.logger.error(`Fallo al notificar cliente: ${err.message}`),
      );

    // To Admin (Confirmation of sent budget)
    this.notificationsService
      .sendAdminNotification(
        `Presupuesto enviado correctamente a ${name} (${email}) para el proyecto "${typedProposal.title}". Precio: ${dto.finalPrice} EUR.`,
      )
      .catch((err: Error) =>
        this.logger.error(`Fallo al notificar admin: ${err.message}`),
      );

    await this.auditService.log(
      'admin',
      'budget_finalized',
      'design_proposals',
      proposalId,
      undefined,
      { budget_url: publicUrl, price: dto.finalPrice },
    );

    return {
      message: 'Presupuesto finalizado y cliente notificado',
      url: publicUrl,
    };
  }

  async createAdminProposal(
    email: string,
    title: string,
    description: string,
  ): Promise<Record<string, unknown>> {
    const client = this.supabaseService.getClient();

    // 1. Find user by email
    const { data: users, error: userError } = await client.rpc(
      'get_user_by_email',
      { email_input: email },
    );

    // Fallback if RPC doesn't exist (profiles table lookup)
    let userId = users?.[0]?.id;
    if (!userId) {
      const { data: profileData } = await client
        .from('profiles')
        .select('id')
        .eq('email', email)
        .single();
      userId = profileData?.id;
    }

    if (!userId)
      throw new NotFoundException('Cliente no encontrado con ese email');

    const insertData = {
      user_id: userId,
      title,
      description,
      status: 'pending',
    };

    const { data, error } = await client
      .from('design_proposals')
      .insert(insertData)
      .select()
      .single();

    if (error) throw new InternalServerErrorException(error.message);
    return data;
  }

  async updateBudgetStatus(
    proposalId: string,
    userId: string,
    status: 'accepted' | 'rejected',
  ) {
    const client = this.supabaseService.getClient();

    const { data: proposal, error: fetchError } = await client
      .from('design_proposals')
      .select('*, profiles(email, full_name)')
      .eq('id', proposalId)
      .eq('user_id', userId)
      .single();

    if (fetchError || !proposal)
      throw new NotFoundException('Presupuesto no encontrado');

    const { error: updateError } = await client
      .from('design_proposals')
      .update({ status })
      .eq('id', proposalId);

    if (updateError)
      throw new InternalServerErrorException(updateError.message);

    const typedProposal = proposal as unknown as ProposalWithProfile;

    // Send email to admin
    await this.notificationsService
      .sendAdminNotification(
        `El cliente ${typedProposal.profiles?.full_name || 'Cliente'} ha ${status === 'accepted' ? 'ACEPTADO' : 'RECHAZADO'} el presupuesto para: ${typedProposal.title}`,
      )
      .catch((err) =>
        this.logger.error(`Fallo al notificar admin: ${err.message}`),
      );

    await this.auditService.log(
      userId,
      `budget_${status}`,
      'design_proposals',
      proposalId,
    );

    return { message: `Presupuesto ${status}` };
  }

  async findAllPaginated(
    pagination: PaginationDto,
  ): Promise<PaginatedResponse<Record<string, unknown>>> {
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
      .order(pagination.sortBy ?? 'created_at', {
        ascending: pagination.sortOrder === 'asc',
      })
      .range(from, to);

    if (error) throw new InternalServerErrorException(error.message);

    const total = count ?? 0;
    // Admin: strip user_id (profiles.full_name/email already included) but keep design_file_url
    const sanitizedData = (data ?? []).map(({ user_id, ...rest }) => rest);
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
      .insert(insertData as unknown as Record<string, unknown>)
      .select()
      .single();

    if (error) throw new InternalServerErrorException(error.message);
    return sanitizeBudget(data as Record<string, unknown>);
  }
}
