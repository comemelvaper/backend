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
import {
  sanitizeBudget,
  sanitizeBudgets,
  SanitizedBudget,
} from '../../common/utils/sanitize-response';
import { DbDesignProposal } from '../../common/interfaces/database.interfaces';
import { jsPDF } from 'jspdf';

interface BudgetFinalizeResponse {
  message: string;
  url: string;
}

interface BudgetDetails {
  adminNotes?: string;
  items?: {
    name: string;
    quantity: number;
    unitPrice: number;
  }[];
  finalPrice?: number;
  discount?: number;
  budget_url?: string;
}

interface ProposalWithProfile extends DbDesignProposal {
  profiles: {
    email: string;
    full_name: string;
  } | null;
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
    details: BudgetDetails,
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
      details.items.forEach((item) => {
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

  async updateBudgetAdmin(
    id: string,
    dto: UpdateBudgetDto,
  ): Promise<SanitizedBudget> {
    const client = this.supabaseService.getClient();

    const { data: proposal, error: fetchError } = await client
      .from('design_proposals')
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, created_at, updated_at, profiles(email, full_name)',
      )
      .eq('id', id)
      .single();

    if (fetchError || !proposal) {
      throw new NotFoundException('Presupuesto no encontrado');
    }

    const typedProposal = proposal as unknown as ProposalWithProfile;
    const updateData: Partial<DbDesignProposal> = {};
    if (dto.finalPrice !== undefined) updateData.final_price = dto.finalPrice;
    if (dto.adminNotes !== undefined) updateData.admin_notes = dto.adminNotes;
    if (dto.status !== undefined) updateData.status = dto.status;

    const currentDetails =
      (typedProposal.proposed_details as BudgetDetails) || {};
    updateData.proposed_details = {
      ...currentDetails,
      ...dto,
    };

    const shouldRegeneratePdf =
      dto.finalPrice !== undefined ||
      dto.adminNotes !== undefined ||
      dto.items !== undefined;

    let publicUrl = typedProposal.budget_url;

    if (shouldRegeneratePdf) {
      publicUrl = await this.generateBudgetPdf(typedProposal, {
        ...currentDetails,
        ...dto,
      });
      updateData.budget_url = publicUrl;
      updateData.admin_pdf_url = publicUrl;
      updateData.client_pdf_url = publicUrl;
    }

    const { data: updated, error: updateError } = await client
      .from('design_proposals')
      .update(updateData)
      .eq('id', id)
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, created_at, updated_at',
      )
      .single();

    if (updateError) {
      throw new InternalServerErrorException(updateError.message);
    }

    if (shouldRegeneratePdf || dto.status) {
      const email = typedProposal.profiles?.email || '';
      const name = typedProposal.profiles?.full_name || 'Cliente';

      await this.notificationsService
        .sendBudgetFinalized(email, name, typedProposal.title, publicUrl || '')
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

    return sanitizeBudget(updated as DbDesignProposal);
  }

  async finalizeBudget(
    proposalId: string,
    dto: FinalizeBudgetDto & { budgetUrl?: string },
  ): Promise<BudgetFinalizeResponse> {
    const client = this.supabaseService.getClient();

    const { data: proposal, error: dbError } = await client
      .from('design_proposals')
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, created_at, updated_at, profiles(email, full_name)',
      )
      .eq('id', proposalId)
      .single();

    if (dbError) throw new InternalServerErrorException(dbError.message);
    const typedProposal = proposal as unknown as ProposalWithProfile;

    let publicUrl = dto.budgetUrl;

    if (!publicUrl) {
      publicUrl = await this.generateBudgetPdf(typedProposal, dto);
    }

    const { error: updateError } = await client
      .from('design_proposals')
      .update({
        budget_url: publicUrl,
        admin_pdf_url: publicUrl,
        client_pdf_url: publicUrl,
        status: 'reviewing',
        final_price: dto.finalPrice,
        proposed_details: dto,
      })
      .eq('id', proposalId);

    if (updateError)
      throw new InternalServerErrorException(updateError.message);

    const email = typedProposal.profiles?.email || '';
    const name = typedProposal.profiles?.full_name || 'Cliente';

    this.notificationsService
      .sendBudgetFinalized(email, name, typedProposal.title, publicUrl || '')
      .catch((err: Error) =>
        this.logger.error(`Fallo al notificar cliente: ${err.message}`),
      );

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
      url: publicUrl || '',
    };
  }

  async createAdminProposal(
    email: string,
    title: string,
    description: string,
  ): Promise<SanitizedBudget> {
    const client = this.supabaseService.getClient();

    const { data: users } = await client.rpc('get_user_by_email', {
      email_input: email,
    });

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

    const insertData: Partial<DbDesignProposal> = {
      user_id: userId,
      title,
      description,
      status: 'requested',
    };

    const { data, error } = await client
      .from('design_proposals')
      .insert(insertData)
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, created_at, updated_at',
      )
      .single();

    if (error) throw new InternalServerErrorException(error.message);
    return sanitizeBudget(data as DbDesignProposal);
  }

  async updateBudgetStatus(
    proposalId: string,
    userId: string,
    status: 'accepted' | 'rejected',
  ): Promise<{ message: string }> {
    const client = this.supabaseService.getClient();

    const { data: proposal, error: fetchError } = await client
      .from('design_proposals')
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, created_at, updated_at, profiles(email, full_name)',
      )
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
  ): Promise<PaginatedResponse<SanitizedBudget>> {
    const client = this.supabaseService.getClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { count } = await client
      .from('design_proposals')
      .select('id', { count: 'exact', head: true });

    const { data, error } = await client
      .from('design_proposals')
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, created_at, updated_at, profiles(full_name, email)',
      )
      .order(pagination.sortBy ?? 'created_at', {
        ascending: pagination.sortOrder === 'asc',
      })
      .range(from, to);

    if (error) throw new InternalServerErrorException(error.message);

    const total = count ?? 0;
    return {
      data: sanitizeBudgets(data as DbDesignProposal[]),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async createProposal(
    userId: string,
    title: string,
    description: string,
    productId?: string,
    designFileUrl?: string,
    designPreferences?: string,
  ): Promise<SanitizedBudget> {
    const client = this.supabaseService.getClient();

    const insertData: Partial<DbDesignProposal> & { product_id?: string } = {
      user_id: userId,
      title,
      description,
      status: 'requested',
    };
    if (productId) insertData.product_id = productId;
    if (designFileUrl) insertData.design_file_url = designFileUrl;

    // Si hay preferencias de diseño, las guardamos en proposed_details para el admin
    if (designPreferences) {
      insertData.proposed_details = { designPreferences };
    }

    const { data, error } = await client
      .from('design_proposals')
      .insert(insertData)
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, created_at, updated_at, profiles(email, full_name)',
      )
      .single();

    if (error) throw new InternalServerErrorException(error.message);

    const typedProposal = data as unknown as ProposalWithProfile;
    const clientEmail = typedProposal.profiles?.email || '';
    const clientName = typedProposal.profiles?.full_name || 'Cliente';

    // Notificamos al cliente
    this.notificationsService
      .sendBudgetRequested(clientEmail, clientName, title)
      .catch((err) =>
        this.logger.error(`Error enviando auto-reply: ${err.message}`),
      );

    // Notificamos al admin
    this.notificationsService
      .sendAdminNotification(
        `Nuevo presupuesto solicitado por ${clientName} (${clientEmail}): "${title}"`,
      )
      .catch((err) =>
        this.logger.error(`Error enviando aviso admin: ${err.message}`),
      );

    return sanitizeBudget(data as unknown as DbDesignProposal);
  }
}
