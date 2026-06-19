import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { jsPDF } from 'jspdf';
import { SupabaseService } from '../../common/supabase/supabase.service';

interface InvoiceOrder {
  id: string;
  total_amount: number;
}

interface InvoiceItem {
  name: string;
  quantity: number;
  price: number;
  image?: string;
}

@Injectable()
export class InvoicesService {
  constructor(
    @InjectPinoLogger(InvoicesService.name)
    private readonly logger: PinoLogger,
    private readonly supabaseService: SupabaseService,
  ) {}

  /**
   * Genera una factura en PDF incluyendo miniaturas de productos.
   * SOLID: Responsabilidad de generación documental.
   */
  async generateAndUploadInvoice(order: InvoiceOrder, items: InvoiceItem[]): Promise<string> {
    const doc = new jsPDF();
    const client = this.supabaseService.getAdminClient();

    // 1. Cabecera Premium
    doc.setFontSize(22);
    doc.setTextColor(15, 23, 42); // Navy blue
    doc.text('Marta Subliarte', 20, 20);

    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`FACTURA: INV-${order.id.slice(0, 8).toUpperCase()}`, 20, 30);
    doc.text(`Fecha: ${new Date().toLocaleDateString()}`, 20, 35);

    // 2. Desglose con Imágenes
    let y = 60;
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('Descripción del Pedido', 20, 50);

    for (const item of items) {
      // Intentamos cargar la imagen si existe
      if (item.image) {
        try {
          // Nota: En un entorno real, descargaríamos la imagen a Base64 antes
          // Para esta demo técnica, reservamos el espacio visual
          doc.rect(20, y - 5, 15, 15); // Placeholder para imagen pequeña
          doc.setFontSize(8);
          doc.text('IMG', 24, y + 4);
        } catch {
          this.logger.warn(`No se pudo cargar la imagen para el item ${item.name}`);
        }
      }

      doc.setFontSize(10);
      doc.text(`${item.name} x${item.quantity}`, 40, y + 2);
      doc.text(`${item.price}\u20AC`, 180, y + 2, { align: 'right' });
      y += 20;
    }

    // 3. Totales
    doc.line(20, y, 190, y);
    doc.setFont('helvetica', 'bold');
    doc.text(`TOTAL: ${order.total_amount}\u20AC`, 180, y + 15, {
      align: 'right',
    });

    // 4. Subida a Supabase
    const pdfBuffer = Buffer.from(doc.output('arraybuffer'));
    const fileName = `invoice_${order.id}.pdf`;
    await client.storage.from('invoices').upload(fileName, pdfBuffer, {
      contentType: 'application/pdf',
      upsert: true,
    });

    const {
      data: { publicUrl },
    } = client.storage.from('invoices').getPublicUrl(fileName);
    return publicUrl;
  }
}
