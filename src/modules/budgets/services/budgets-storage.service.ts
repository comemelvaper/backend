import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SupabaseService } from '../../../common/supabase/supabase.service';
import { PdfService } from '../../pdf/pdf.service';
import { DbDesignProposal } from '../../../common/interfaces/database.interfaces';

interface PdfResult {
  url: string;
  path: string;
  buffer: Uint8Array;
}

interface BudgetItem {
  name: string;
  quantity?: number;
  unitPrice?: number;
  units?: number;
  pvpUnidadBase?: number;
  pvpFolios?: number;
  pvpMaquinas?: number;
  pvpTintas?: number;
}

interface BudgetDetails {
  adminNotes?: string;
  items?: BudgetItem[];
  finalPrice?: number;
  discount?: number;
  budget_url?: string;
  discountPercent?: number;
}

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
export class BudgetsStorageService {
  constructor(
    @InjectPinoLogger(BudgetsStorageService.name)
    private readonly logger: PinoLogger,
    private readonly supabaseService: SupabaseService,
    private readonly pdfService: PdfService,
  ) {}

  async generateSignedUrl(filePath: string, expiresIn = 604800): Promise<string> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client.storage
      .from('budgets')
      .createSignedUrl(filePath, expiresIn);
    if (error || !data?.signedUrl) {
      this.logger.error(`Failed to generate signed URL for ${filePath}: ${error?.message}`);
      throw new InternalServerErrorException('Error al generar URL del PDF');
    }
    return data.signedUrl;
  }

  async getAdminPdfSignedUrl(filePath: string): Promise<string> {
    const TEN_YEARS_SECONDS = 315_360_000;
    return this.generateSignedUrl(filePath, TEN_YEARS_SECONDS);
  }

  async uploadQuoteImages(files: Express.Multer.File[]): Promise<string[]> {
    const client = this.supabaseService.getAdminClient();
    try {
      const urls = await Promise.all(
        files.map(async (file) => {
          const ext = file.originalname.split('.').pop();
          const fileName = `quote-ref_${Math.random().toString(36).substring(2)}-${Date.now()}.${ext}`;
          const filePath = `quote-images/${fileName}`;

          const { error } = await client.storage.from('budgets').upload(filePath, file.buffer, {
            contentType: file.mimetype,
            upsert: false,
          });

          if (error) {
            this.logger.error(`Error subiendo imagen de referencia: ${error.message}`);
            throw new InternalServerErrorException(
              'Error al subir la imagen. Verificá que sea un archivo válido e intentá de nuevo.',
            );
          }
          return this.generateSignedUrl(filePath);
        }),
      );
      return urls;
    } catch (err) {
      if (err instanceof InternalServerErrorException) throw err;
      throw new InternalServerErrorException('Error al subir las imágenes de referencia');
    }
  }

  async uploadAdminPdf(
    proposalId: string,
    fileBuffer: Buffer,
  ): Promise<{ filePath: string; signedUrl: string }> {
    const client = this.supabaseService.getAdminClient();
    const filePath = `admin-uploads/${proposalId}.pdf`;

    const { error: uploadError } = await client.storage
      .from('budgets')
      .upload(filePath, fileBuffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadError) {
      this.logger.error(`Admin PDF upload error: ${uploadError.message}`);
      throw new InternalServerErrorException('Error al subir el archivo PDF. Intentá de nuevo.');
    }

    const signedUrl = await this.generateSignedUrl(filePath);
    return { filePath, signedUrl };
  }

  async generateRequestPdfBuffer(proposal: ProposalWithProfile): Promise<Uint8Array | null> {
    const clientName = proposal.profiles?.full_name || proposal.guest_name || 'Cliente';
    const clientEmail = proposal.profiles?.email || proposal.guest_email || 'N/A';

    return await this.pdfService.generateBudgetRequestPdf({
      clientName,
      clientEmail,
      clientPhone: proposal.phone ?? undefined,
      items: [proposal.title],
      designNotes: proposal.description,
      referenceNumber: proposal.id.slice(0, 8).toUpperCase(),
      date: new Date().toLocaleDateString('es-ES'),
    });
  }

  async uploadRequestPdf(
    proposalId: string,
    pdfBuffer: Uint8Array,
  ): Promise<{ filePath: string; signedUrl: string }> {
    const client = this.supabaseService.getAdminClient();
    const filePath = `budget-pdfs/client/${proposalId}.pdf`;
    const { error: uploadError } = await client.storage
      .from('budgets')
      .upload(filePath, pdfBuffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadError) {
      this.logger.error(`PDF upload error: ${uploadError.message}`);
      throw new InternalServerErrorException('Error al subir PDF de solicitud');
    }
    const signedUrl = await this.generateSignedUrl(filePath);
    return { filePath, signedUrl };
  }

  /**
   * Sube al bucket privado `budgets` un PDF ya generado (Puppeteer) bajo
   * `finalized/budget_{id}_{timestamp}.pdf`. Devuelve path + signed URL.
   *
   * Convive con `generateBudgetPdf()` (legacy PDFKit) sin pisar nombres de
   * archivo. Se usa desde el flow `sendFinalPdf` del endpoint nuevo.
   */
  async uploadFinalBudgetPdf(
    proposalId: string,
    pdfBuffer: Buffer,
  ): Promise<{ filePath: string; signedUrl: string }> {
    const client = this.supabaseService.getAdminClient();
    const fileName = `budget_${proposalId}_${Date.now()}.pdf`;
    const filePath = `finalized/${fileName}`;

    const { error: uploadError } = await client.storage
      .from('budgets')
      .upload(filePath, pdfBuffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadError) {
      this.logger.error(`Final PDF upload error: ${uploadError.message}`);
      throw new InternalServerErrorException('Error al subir el PDF final del presupuesto.');
    }

    const signedUrl = await this.generateSignedUrl(filePath);
    return { filePath, signedUrl };
  }

  async generateBudgetPdf(
    proposal: ProposalWithProfile,
    details: BudgetDetails,
  ): Promise<PdfResult> {
    const client = this.supabaseService.getAdminClient();
    const finalPrice = details.finalPrice ?? proposal.final_price ?? 0;
    const today = new Date().toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    const pdfBuffer = await this.pdfService.generateBudgetResponsePdf({
      clientName: proposal.profiles?.full_name ?? proposal.guest_name ?? 'Cliente',
      clientEmail: proposal.profiles?.email ?? proposal.guest_email ?? undefined,
      clientPhone: proposal.profiles?.phone ?? proposal.phone ?? undefined,
      referenceNumber: proposal.id.slice(0, 8).toUpperCase(),
      items: (details.items ?? []).map((item) => {
        // Mapeo inteligente: Si viene del nuevo sistema usa units/pvpUnidadBase, si no usa quantity/unitPrice
        const quantity = item.units ?? item.quantity ?? 1;
        const basePrice = item.pvpUnidadBase ?? item.unitPrice ?? 0;

        // Sumar todos los extras si existen
        const extras = (item.pvpFolios ?? 0) + (item.pvpMaquinas ?? 0) + (item.pvpTintas ?? 0);

        return {
          name: item.name || 'Producto personalizado',
          qty: quantity,
          unitPrice: basePrice + extras,
          customization: undefined,
        };
      }),
      discount: details.discount ?? details.discountPercent,
      discountType: details.discountPercent !== undefined ? 'percent' : 'fixed',
      totalPrice: finalPrice,
      adminNotes: details.adminNotes,
      date: today,
    });

    const buffer = new Uint8Array(pdfBuffer);
    const fileName = `budget_${proposal.id}_${Date.now()}.pdf`;
    const filePath = `finalized/${fileName}`;

    const { error: uploadError } = await client.storage.from('budgets').upload(filePath, buffer, {
      contentType: 'application/pdf',
      upsert: true,
    });

    if (uploadError) {
      this.logger.error(`Error de carga PDF: ${uploadError.message}`);
      throw new InternalServerErrorException('Error al subir el documento PDF');
    }

    const signedUrl = await this.generateSignedUrl(filePath);
    return { url: signedUrl, path: filePath, buffer };
  }
}
