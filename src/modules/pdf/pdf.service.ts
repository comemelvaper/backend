import { Injectable, Logger } from '@nestjs/common';
import PDFDocument from 'pdfkit';

interface BudgetRequestData {
  clientName: string;
  clientEmail: string;
  clientPhone?: string;
  items: string[];
  designNotes?: string;
  referenceNumber: string;
  date: string;
}

interface BudgetResponseItem {
  name: string;
  qty: number;
  unitPrice: number;
}

interface BudgetResponseData {
  clientName: string;
  referenceNumber: string;
  items: BudgetResponseItem[];
  discount?: number;
  totalPrice: number;
  adminNotes?: string;
  date: string;
}

interface OrderSummaryItem {
  name: string;
  qty: number;
  unitPrice: number;
  imageUrl?: string;
}

interface OrderSummaryData {
  clientName: string;
  clientEmail: string;
  orderNumber: string;
  items: OrderSummaryItem[];
  totalAmount: number;
  shippingAddress?: string;
  customerNotes?: string;
  date: string;
}

const BRAND_COLOR = '#0f172a';
const ACCENT_COLOR = '#6366f1';
const LIGHT_BG = '#f8fafc';
const FOOTER_TEXT =
  'Gracias por confiar en Marta Designs | martasubliarte.com | WhatsApp: +34 676 791 445';

@Injectable()
export class PdfService {
  private readonly logger = new Logger(PdfService.name);

  private addHeader(doc: PDFKit.PDFDocument): void {
    doc
      .fontSize(26)
      .font('Helvetica-Bold')
      .fillColor(BRAND_COLOR)
      .text('MARTA DESIGNS', 50, 40, { align: 'center' });

    doc
      .fontSize(11)
      .font('Helvetica')
      .fillColor('#64748b')
      .text('Regalos Personalizados con Amor', 50, 70, { align: 'center' });

    doc
      .moveTo(50, 95)
      .lineTo(doc.page.width - 50, 95)
      .strokeColor(ACCENT_COLOR)
      .lineWidth(1.5)
      .stroke();
  }

  private addFooter(doc: PDFKit.PDFDocument): void {
    const bottomY = doc.page.height - 80;

    doc
      .moveTo(50, bottomY)
      .lineTo(doc.page.width - 50, bottomY)
      .strokeColor('#e2e8f0')
      .lineWidth(0.5)
      .stroke();

    doc
      .fontSize(9)
      .font('Helvetica')
      .fillColor('#94a3b8')
      .text(FOOTER_TEXT, 50, bottomY + 10, {
        align: 'center',
        width: doc.page.width - 100,
      });

    doc
      .fontSize(10)
      .font('Helvetica-Oblique')
      .fillColor(ACCENT_COLOR)
      .text('Con carino, Marta', 50, bottomY + 35, { align: 'center' });
  }

  private docToBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunks: Uint8Array[] = [];
      doc.on('data', (chunk: Uint8Array) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      doc.end();
    });
  }

  async generateBudgetRequestPdf(data: BudgetRequestData): Promise<Buffer> {
    this.logger.log(
      `Generating budget request PDF for ref: ${data.referenceNumber}`,
    );
    const doc = new PDFDocument({ size: 'A4', margin: 50 });

    this.addHeader(doc);

    let y = 115;

    // Title
    doc
      .fontSize(16)
      .font('Helvetica-Bold')
      .fillColor(BRAND_COLOR)
      .text('Solicitud de Presupuesto', 50, y);
    y += 30;

    // Reference and date
    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#334155')
      .text(`Referencia: ${data.referenceNumber}`, 50, y)
      .text(`Fecha: ${data.date}`, 350, y);
    y += 25;

    // Client info box
    doc
      .rect(50, y, doc.page.width - 100, 55)
      .fillAndStroke(LIGHT_BG, '#e2e8f0');
    y += 10;
    doc
      .fontSize(10)
      .font('Helvetica-Bold')
      .fillColor(BRAND_COLOR)
      .text('Datos del Cliente', 65, y);
    y += 15;
    doc
      .font('Helvetica')
      .fillColor('#334155')
      .text(`Nombre: ${data.clientName}`, 65, y)
      .text(`Email: ${data.clientEmail}`, 300, y);
    y += 12;
    if (data.clientPhone) {
      doc.text(`Telefono: ${data.clientPhone}`, 65, y);
    }
    y += 25;

    // Items
    if (data.items.length > 0) {
      doc
        .fontSize(12)
        .font('Helvetica-Bold')
        .fillColor(BRAND_COLOR)
        .text('Articulos Solicitados', 50, y);
      y += 20;

      for (const item of data.items) {
        doc
          .fontSize(10)
          .font('Helvetica')
          .fillColor('#334155')
          .text(`  - ${item}`, 60, y);
        y += 15;
      }
      y += 10;
    }

    // Design notes
    if (data.designNotes) {
      doc
        .fontSize(12)
        .font('Helvetica-Bold')
        .fillColor(BRAND_COLOR)
        .text('Notas de Diseno', 50, y);
      y += 18;
      doc
        .fontSize(10)
        .font('Helvetica')
        .fillColor('#334155')
        .text(data.designNotes, 60, y, { width: doc.page.width - 120 });
    }

    this.addFooter(doc);
    return this.docToBuffer(doc);
  }

  async generateBudgetResponsePdf(data: BudgetResponseData): Promise<Buffer> {
    this.logger.log(
      `Generating budget response PDF for ref: ${data.referenceNumber}`,
    );
    const doc = new PDFDocument({ size: 'A4', margin: 50 });

    this.addHeader(doc);

    let y = 115;

    // Title
    doc
      .fontSize(16)
      .font('Helvetica-Bold')
      .fillColor(BRAND_COLOR)
      .text('Presupuesto', 50, y);
    y += 30;

    // Reference and date
    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#334155')
      .text(`Referencia: ${data.referenceNumber}`, 50, y)
      .text(`Fecha: ${data.date}`, 350, y);
    y += 15;
    doc.text(`Cliente: ${data.clientName}`, 50, y);
    y += 25;

    // Items table header
    const col1 = 50;
    const col2 = 320;
    const col3 = 390;
    const col4 = 460;

    doc
      .rect(col1, y, doc.page.width - 100, 20)
      .fillAndStroke(BRAND_COLOR, BRAND_COLOR);
    doc
      .fontSize(9)
      .font('Helvetica-Bold')
      .fillColor('#ffffff')
      .text('Producto', col1 + 8, y + 5)
      .text('Cant.', col2, y + 5)
      .text('Precio/u', col3, y + 5)
      .text('Subtotal', col4, y + 5);
    y += 22;

    // Items rows
    for (let i = 0; i < data.items.length; i++) {
      const item = data.items[i];
      const rowBg = i % 2 === 0 ? '#ffffff' : LIGHT_BG;
      doc.rect(col1, y, doc.page.width - 100, 18).fill(rowBg);
      doc
        .fontSize(9)
        .font('Helvetica')
        .fillColor('#334155')
        .text(item.name, col1 + 8, y + 4, { width: 260 })
        .text(String(item.qty), col2, y + 4)
        .text(`${item.unitPrice.toFixed(2)} EUR`, col3, y + 4)
        .text(`${(item.qty * item.unitPrice).toFixed(2)} EUR`, col4, y + 4);
      y += 18;
    }

    y += 10;

    // Discount
    if (data.discount && data.discount > 0) {
      doc
        .fontSize(10)
        .font('Helvetica')
        .fillColor('#16a34a')
        .text(`Descuento aplicado: -${data.discount}%`, col3 - 80, y);
      y += 18;
    }

    // Total
    doc
      .rect(col3 - 80, y, doc.page.width - 100 - col3 + 130, 25)
      .fillAndStroke(ACCENT_COLOR, ACCENT_COLOR);
    doc
      .fontSize(13)
      .font('Helvetica-Bold')
      .fillColor('#ffffff')
      .text(`TOTAL: ${data.totalPrice.toFixed(2)} EUR`, col3 - 70, y + 6);
    y += 40;

    // Admin notes
    if (data.adminNotes) {
      doc
        .fontSize(11)
        .font('Helvetica-Bold')
        .fillColor(BRAND_COLOR)
        .text('Notas', 50, y);
      y += 16;
      doc
        .fontSize(10)
        .font('Helvetica')
        .fillColor('#334155')
        .text(data.adminNotes, 60, y, { width: doc.page.width - 120 });
    }

    this.addFooter(doc);
    return this.docToBuffer(doc);
  }

  async generateOrderSummaryPdf(data: OrderSummaryData): Promise<Buffer> {
    this.logger.log(
      `Generating order summary PDF for order: ${data.orderNumber}`,
    );
    const doc = new PDFDocument({ size: 'A4', margin: 50 });

    this.addHeader(doc);

    let y = 115;

    // Title
    doc
      .fontSize(16)
      .font('Helvetica-Bold')
      .fillColor(BRAND_COLOR)
      .text('Resumen de Pedido', 50, y);
    y += 30;

    // Order info
    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#334155')
      .text(`Pedido: #${data.orderNumber}`, 50, y)
      .text(`Fecha: ${data.date}`, 350, y);
    y += 25;

    // Client info box
    doc
      .rect(50, y, doc.page.width - 100, data.shippingAddress ? 70 : 55)
      .fillAndStroke(LIGHT_BG, '#e2e8f0');
    y += 10;
    doc
      .fontSize(10)
      .font('Helvetica-Bold')
      .fillColor(BRAND_COLOR)
      .text('Datos del Cliente', 65, y);
    y += 15;
    doc
      .font('Helvetica')
      .fillColor('#334155')
      .text(`Nombre: ${data.clientName}`, 65, y)
      .text(`Email: ${data.clientEmail}`, 300, y);
    y += 12;
    if (data.shippingAddress) {
      doc.text(`Direccion: ${data.shippingAddress}`, 65, y);
      y += 12;
    }
    y += 25;

    // Items table
    const col1 = 50;
    const col2 = 320;
    const col3 = 390;
    const col4 = 460;

    doc
      .rect(col1, y, doc.page.width - 100, 20)
      .fillAndStroke(BRAND_COLOR, BRAND_COLOR);
    doc
      .fontSize(9)
      .font('Helvetica-Bold')
      .fillColor('#ffffff')
      .text('Producto', col1 + 8, y + 5)
      .text('Cant.', col2, y + 5)
      .text('Precio/u', col3, y + 5)
      .text('Subtotal', col4, y + 5);
    y += 22;

    const ROW_HEIGHT = 40; // Taller rows to accommodate product images
    for (let i = 0; i < data.items.length; i++) {
      const item = data.items[i];
      const rowBg = i % 2 === 0 ? '#ffffff' : LIGHT_BG;
      doc.rect(col1, y, doc.page.width - 100, ROW_HEIGHT).fill(rowBg);

      // Product image (if available)
      if (item.imageUrl) {
        try {
          doc.image(item.imageUrl, col1 + 4, y + 4, {
            width: 32,
            height: 32,
            fit: [32, 32],
          });
        } catch {
          // Image loading can fail for external URLs — continue without it
          this.logger.warn(
            `Could not load product image for PDF: ${item.imageUrl}`,
          );
        }
      }

      const textX = item.imageUrl ? col1 + 42 : col1 + 8;
      doc
        .fontSize(9)
        .font('Helvetica')
        .fillColor('#334155')
        .text(item.name, textX, y + 14, { width: col2 - textX - 8 })
        .text(String(item.qty), col2, y + 14)
        .text(`${item.unitPrice.toFixed(2)} EUR`, col3, y + 14)
        .text(`${(item.qty * item.unitPrice).toFixed(2)} EUR`, col4, y + 14);
      y += ROW_HEIGHT;
    }

    y += 10;

    // Customer notes
    if (data.customerNotes) {
      doc
        .fontSize(11)
        .font('Helvetica-Bold')
        .fillColor(BRAND_COLOR)
        .text('Notas del Cliente', 50, y);
      y += 16;
      doc
        .fontSize(10)
        .font('Helvetica')
        .fillColor('#334155')
        .text(data.customerNotes, 60, y, { width: doc.page.width - 120 });
      y += 25;
    }

    // Total
    doc
      .rect(col3 - 80, y, doc.page.width - 100 - col3 + 130, 25)
      .fillAndStroke(ACCENT_COLOR, ACCENT_COLOR);
    doc
      .fontSize(13)
      .font('Helvetica-Bold')
      .fillColor('#ffffff')
      .text(`TOTAL: ${data.totalAmount.toFixed(2)} EUR`, col3 - 70, y + 6);

    this.addFooter(doc);
    return this.docToBuffer(doc);
  }
}
