import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import PDFDocument from 'pdfkit';
import Decimal from 'decimal.js';
import {
  renderBudgetPreviewHtml,
  type BudgetPreviewData,
} from './templates/budget-preview.template';
import { PuppeteerBrowserPoolService } from './services/puppeteer-browser-pool.service';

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
  customization?: string;
}

interface BudgetResponseData {
  clientName: string;
  clientEmail?: string;
  clientPhone?: string;
  referenceNumber: string;
  items: BudgetResponseItem[];
  discount?: number;
  discountType?: 'percent' | 'fixed';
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

// Brand palette — matches email-templates.ts exactly
const BRAND_PRIMARY = '#0f172a';
const BRAND_ACCENT = '#6366f1';
const BRAND_ROSE = '#f43f5e';
const GRADIENT_START = '#667eea'; // email header gradient start
const GRADIENT_END = '#764ba2'; // email header gradient end
const TEXT_DARK = '#1e293b';
const TEXT_MUTED = '#64748b';
const TEXT_LIGHT = '#94a3b8';
const LIGHT_BG = '#f8fafc';
const INFO_BOX_BG = '#f0f4ff'; // matches email infoBox background
const BORDER_COLOR = '#e2e8f0';
const SUCCESS_GREEN = '#16a34a';

const BUSINESS_NAME = 'Marta Subliarte';
const BUSINESS_TAGLINE = 'Regalos personalizados con amor';
const BUSINESS_URL = 'www.martasubliarte.com';
const BUSINESS_EMAIL = 'martasubliarte@martasubliarte.com';
const BUSINESS_PHONE = '+34 676 791 445';

@Injectable()
export class PdfService {
  constructor(
    @InjectPinoLogger(PdfService.name)
    private readonly logger: PinoLogger,
    private readonly browserPool: PuppeteerBrowserPoolService,
  ) {}

  // ────────────────────────────────────────────────────────
  //  SHARED LAYOUT HELPERS
  // ────────────────────────────────────────────────────────

  private addHeader(doc: PDFKit.PDFDocument): void {
    const pageW = doc.page.width;
    const HEADER_H = 112;

    // Gradient background — matches email template header exactly
    const grad = doc.linearGradient(0, 0, pageW, HEADER_H);
    grad.stop(0, GRADIENT_START);
    grad.stop(1, GRADIENT_END);
    doc.rect(0, 0, pageW, HEADER_H).fill(grad);

    // Brand name — white, uppercase, bold (same weight as email h1)
    doc
      .fontSize(26)
      .font('Helvetica-Bold')
      .fillColor('#ffffff')
      .text(BUSINESS_NAME.toUpperCase(), 50, 26, { align: 'center' });

    // Tagline — near-white italic
    doc
      .fontSize(10)
      .font('Helvetica-Oblique')
      .fillColor('#dde4ff')
      .text(BUSINESS_TAGLINE, 50, 61, { align: 'center' });

    // Thin white separator (mirrors email's decorative line)
    const cx = pageW / 2;
    doc
      .moveTo(cx - 55, 80)
      .lineTo(cx + 55, 80)
      .strokeColor('#ffffff')
      .lineWidth(0.5)
      .stroke();

    // Contact info — indigo-200 on gradient (readable, matches email footer)
    doc
      .fontSize(7.5)
      .font('Helvetica')
      .fillColor('#c7d2fe')
      .text(`${BUSINESS_URL}  ·  ${BUSINESS_PHONE}  ·  ${BUSINESS_EMAIL}`, 50, 88, {
        align: 'center',
        width: pageW - 100,
      });
  }

  private addPaymentTerms(doc: PDFKit.PDFDocument, y: number): number {
    // Payment terms box
    const boxX = 50;
    const boxW = doc.page.width - 100;

    doc.rect(boxX, y, boxW, 70).fillAndStroke(LIGHT_BG, BORDER_COLOR);

    y += 10;
    doc
      .fontSize(10)
      .font('Helvetica-Bold')
      .fillColor(BRAND_PRIMARY)
      .text('Condiciones de Pago', boxX + 15, y);
    y += 16;

    doc
      .fontSize(9)
      .font('Helvetica')
      .fillColor(TEXT_DARK)
      .text('Se requiere un anticipo del 50% para comenzar el pedido.', boxX + 15, y, {
        width: boxW - 30,
      });
    y += 14;

    doc
      .fontSize(9)
      .font('Helvetica')
      .fillColor(TEXT_DARK)
      .text(
        'Métodos de pago aceptados: Bizum | Transferencia bancaria | Tarjeta (Stripe)',
        boxX + 15,
        y,
        { width: boxW - 30 },
      );

    return y + 30;
  }

  private addSignature(doc: PDFKit.PDFDocument, y: number): number {
    const centerX = doc.page.width / 2;

    // Rose petal decorative lines flanking the text
    doc
      .moveTo(centerX - 80, y)
      .lineTo(centerX - 10, y)
      .strokeColor(BRAND_ROSE)
      .lineWidth(0.8)
      .stroke();
    doc
      .moveTo(centerX + 10, y)
      .lineTo(centerX + 80, y)
      .strokeColor(BRAND_ROSE)
      .lineWidth(0.8)
      .stroke();

    // Small rose diamond ornament
    doc.circle(centerX, y, 2.5).fillColor(BRAND_ROSE).fill();

    y += 14;
    doc
      .fontSize(13)
      .font('Helvetica-Oblique')
      .fillColor(BRAND_ACCENT)
      .text('Con cariño, Marta', 50, y, { align: 'center' });

    y += 18;
    doc
      .fontSize(8)
      .font('Helvetica')
      .fillColor(TEXT_LIGHT)
      .text('Gracias por confiar en Marta Subliarte', 50, y, {
        align: 'center',
        width: doc.page.width - 100,
      });

    return y + 20;
  }

  private addFooter(doc: PDFKit.PDFDocument): void {
    const bottomY = doc.page.height - 52;
    const pageW = doc.page.width;

    // Thin accent line above footer
    doc
      .moveTo(50, bottomY)
      .lineTo(pageW - 50, bottomY)
      .strokeColor(BRAND_ACCENT)
      .lineWidth(0.75)
      .stroke();

    doc
      .fontSize(7.5)
      .font('Helvetica-Bold')
      .fillColor(TEXT_MUTED)
      .text(BUSINESS_NAME, 50, bottomY + 7, {
        align: 'center',
        width: pageW - 100,
      });

    doc
      .fontSize(7)
      .font('Helvetica')
      .fillColor(TEXT_LIGHT)
      .text(`${BUSINESS_URL}  ·  ${BUSINESS_EMAIL}  ·  ${BUSINESS_PHONE}`, 50, bottomY + 20, {
        align: 'center',
        width: pageW - 100,
      });
  }

  private addClientInfoBox(
    doc: PDFKit.PDFDocument,
    y: number,
    data: { name: string; email?: string; phone?: string },
  ): number {
    const boxW = doc.page.width - 100;
    const boxH = data.phone ? 62 : 50;

    // Info box with accent left border — matches email infoBox style
    doc.rect(50, y, boxW, boxH).fill(INFO_BOX_BG);
    doc.rect(50, y, 4, boxH).fill(BRAND_ACCENT);

    y += 10;
    doc
      .fontSize(10)
      .font('Helvetica-Bold')
      .fillColor(BRAND_PRIMARY)
      .text('Datos del Cliente', 65, y);
    y += 15;

    doc.font('Helvetica').fontSize(9).fillColor(TEXT_DARK);
    doc.text(`Nombre: ${data.name}`, 65, y);
    if (data.email) {
      doc.text(`Email: ${data.email}`, 300, y);
    }
    y += 13;

    if (data.phone) {
      doc.text(`Teléfono: ${data.phone}`, 65, y);
      y += 13;
    }

    return y + 12;
  }

  private drawTableHeader(
    doc: PDFKit.PDFDocument,
    y: number,
    columns: { label: string; x: number }[],
  ): number {
    const rowH = 22;
    doc.rect(50, y, doc.page.width - 100, rowH).fillAndStroke(BRAND_PRIMARY, BRAND_PRIMARY);

    doc.fontSize(8).font('Helvetica-Bold').fillColor('#ffffff');
    for (const col of columns) {
      doc.text(col.label, col.x, y + 7);
    }

    return y + rowH;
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

  // ────────────────────────────────────────────────────────
  //  BUDGET REQUEST PDF (client → admin)
  // ────────────────────────────────────────────────────────

  async generateBudgetRequestPdf(data: BudgetRequestData): Promise<Buffer> {
    this.logger.info(`Generating budget request PDF for ref: ${data.referenceNumber}`);
    const doc = new PDFDocument({ size: 'A4', margin: 50 });

    this.addHeader(doc);

    let y = 115;

    // Title
    doc
      .fontSize(16)
      .font('Helvetica-Bold')
      .fillColor(BRAND_PRIMARY)
      .text('Solicitud de Presupuesto', 50, y);
    y += 28;

    // Reference and date
    doc
      .fontSize(9)
      .font('Helvetica')
      .fillColor(TEXT_MUTED)
      .text(`Referencia: ${data.referenceNumber}`, 50, y)
      .text(`Fecha: ${data.date}`, 350, y);
    y += 22;

    // Client info
    y = this.addClientInfoBox(doc, y, {
      name: data.clientName,
      email: data.clientEmail,
      phone: data.clientPhone,
    });

    // Items
    if (data.items.length > 0) {
      doc
        .fontSize(11)
        .font('Helvetica-Bold')
        .fillColor(BRAND_PRIMARY)
        .text('Artículos Solicitados', 50, y);
      y += 18;

      for (const item of data.items) {
        doc.fontSize(9).font('Helvetica').fillColor(TEXT_DARK).text(`  •  ${item}`, 60, y);
        y += 14;
      }
      y += 8;
    }

    // Design notes
    if (data.designNotes) {
      doc
        .fontSize(11)
        .font('Helvetica-Bold')
        .fillColor(BRAND_PRIMARY)
        .text('Notas de Diseño', 50, y);
      y += 16;
      doc
        .fontSize(9)
        .font('Helvetica')
        .fillColor(TEXT_DARK)
        .text(data.designNotes, 60, y, { width: doc.page.width - 120 });
    }

    this.addFooter(doc);
    return this.docToBuffer(doc);
  }

  // ────────────────────────────────────────────────────────
  //  BUDGET RESPONSE PDF (admin → client)
  // ────────────────────────────────────────────────────────

  async generateBudgetResponsePdf(data: BudgetResponseData): Promise<Buffer> {
    this.logger.info(`Generating budget response PDF for ref: ${data.referenceNumber}`);
    const doc = new PDFDocument({ size: 'A4', margin: 50 });

    this.addHeader(doc);

    let y = 115;

    // Title
    doc.fontSize(18).font('Helvetica-Bold').fillColor(BRAND_PRIMARY).text('Presupuesto', 50, y);
    y += 30;

    // Reference and date
    doc.fontSize(9).font('Helvetica').fillColor(TEXT_MUTED);
    doc.text(`Referencia: ${data.referenceNumber}`, 50, y);
    doc.text(`Fecha: ${data.date}`, 380, y);
    y += 22;

    // Client info box
    y = this.addClientInfoBox(doc, y, {
      name: data.clientName,
      email: data.clientEmail,
      phone: data.clientPhone,
    });

    // ── Itemized table ──
    const col1 = 58;
    const col2 = 280;
    const col3 = 345;
    const col4 = 415;
    const col5 = 480;

    y = this.drawTableHeader(doc, y, [
      { label: 'Producto', x: col1 },
      { label: 'Personalización', x: col2 },
      { label: 'Cant.', x: col3 },
      { label: 'P. Unit.', x: col4 },
      { label: 'Subtotal', x: col5 },
    ]);

    // Item rows
    for (let i = 0; i < data.items.length; i++) {
      const item = data.items[i];
      const rowBg = i % 2 === 0 ? '#ffffff' : LIGHT_BG;
      doc.rect(50, y, doc.page.width - 100, 20).fill(rowBg);
      doc.fontSize(8).font('Helvetica').fillColor(TEXT_DARK);
      doc.text(item.name, col1, y + 6, { width: 215 });
      doc.text(item.customization || '—', col2, y + 6, { width: 60 });
      doc.text(String(item.qty), col3, y + 6);
      doc.text(`${(item.unitPrice ?? 0).toFixed(2)} €`, col4, y + 6);
      doc.text(
        `${new Decimal(item.qty).times(item.unitPrice).toDecimalPlaces(2).toFixed(2)} €`,
        col5,
        y + 6,
      );
      y += 20;
    }

    // Table bottom border
    doc
      .moveTo(50, y)
      .lineTo(doc.page.width - 50, y)
      .strokeColor(BORDER_COLOR)
      .lineWidth(0.5)
      .stroke();
    y += 12;

    // Subtotal (Decimal.js — zero floating point errors)
    const subtotal = data.items
      .reduce((sum, item) => sum.plus(new Decimal(item.qty).times(item.unitPrice)), new Decimal(0))
      .toDecimalPlaces(2)
      .toNumber();
    const totalsX = 380;

    doc
      .fontSize(9)
      .font('Helvetica')
      .fillColor(TEXT_DARK)
      .text('Subtotal:', totalsX, y)
      .text(`${subtotal.toFixed(2)} €`, col5, y);
    y += 16;

    // Discount
    if (data.discount && data.discount > 0) {
      const discountLabel =
        data.discountType === 'fixed'
          ? `Descuento: -${data.discount.toFixed(2)} €`
          : `Descuento (${data.discount}%):`;
      const discountAmount =
        data.discountType === 'fixed'
          ? data.discount
          : new Decimal(subtotal)
              .times(new Decimal(data.discount).div(100))
              .toDecimalPlaces(2)
              .toNumber();

      doc
        .font('Helvetica')
        .fillColor(SUCCESS_GREEN)
        .text(discountLabel, totalsX, y)
        .text(`-${discountAmount.toFixed(2)} €`, col5, y);
      y += 16;
    }

    // Total box
    doc
      .rect(totalsX - 10, y, doc.page.width - 50 - totalsX + 10, 28)
      .fillAndStroke(BRAND_ACCENT, BRAND_ACCENT);
    doc
      .fontSize(14)
      .font('Helvetica-Bold')
      .fillColor('#ffffff')
      .text(`TOTAL: ${data.totalPrice.toFixed(2)} €`, totalsX, y + 7);
    y += 42;

    // Admin notes
    if (data.adminNotes) {
      doc.fontSize(10).font('Helvetica-Bold').fillColor(BRAND_PRIMARY).text('Notas', 50, y);
      y += 14;
      doc
        .fontSize(9)
        .font('Helvetica')
        .fillColor(TEXT_DARK)
        .text(data.adminNotes, 60, y, { width: doc.page.width - 120 });
      y += 24;
    }

    // Payment terms
    y = this.addPaymentTerms(doc, y);

    // Signature
    this.addSignature(doc, y);

    this.addFooter(doc);
    return this.docToBuffer(doc);
  }

  // ────────────────────────────────────────────────────────
  //  ORDER SUMMARY PDF (confirmation)
  // ────────────────────────────────────────────────────────

  async generateOrderSummaryPdf(data: OrderSummaryData): Promise<Buffer> {
    this.logger.info(`Generating order summary PDF for order: ${data.orderNumber}`);
    const doc = new PDFDocument({ size: 'A4', margin: 50 });

    this.addHeader(doc);

    let y = 115;

    // Title
    doc
      .fontSize(16)
      .font('Helvetica-Bold')
      .fillColor(BRAND_PRIMARY)
      .text('Resumen de Pedido', 50, y);
    y += 28;

    // Order info
    doc
      .fontSize(9)
      .font('Helvetica')
      .fillColor(TEXT_MUTED)
      .text(`Pedido: #${data.orderNumber}`, 50, y)
      .text(`Fecha: ${data.date}`, 380, y);
    y += 22;

    // Client info
    y = this.addClientInfoBox(doc, y, {
      name: data.clientName,
      email: data.clientEmail,
    });

    // Shipping address
    if (data.shippingAddress) {
      doc
        .fontSize(9)
        .font('Helvetica-Bold')
        .fillColor(BRAND_PRIMARY)
        .text('Dirección de envío:', 50, y);
      doc.font('Helvetica').fillColor(TEXT_DARK).text(data.shippingAddress, 160, y, { width: 300 });
      y += 18;
    }
    y += 6;

    // Items table
    const col1 = 58;
    const col2 = 330;
    const col3 = 400;
    const col4 = 470;

    y = this.drawTableHeader(doc, y, [
      { label: 'Producto', x: col1 },
      { label: 'Cant.', x: col2 },
      { label: 'Precio/u', x: col3 },
      { label: 'Subtotal', x: col4 },
    ]);

    const ROW_HEIGHT = 40;
    for (let i = 0; i < data.items.length; i++) {
      const item = data.items[i];
      const rowBg = i % 2 === 0 ? '#ffffff' : LIGHT_BG;
      doc.rect(50, y, doc.page.width - 100, ROW_HEIGHT).fill(rowBg);

      if (item.imageUrl) {
        try {
          doc.image(item.imageUrl, 54, y + 4, {
            width: 32,
            height: 32,
            fit: [32, 32],
          });
        } catch {
          this.logger.warn(`Could not load product image for PDF: ${item.imageUrl}`);
        }
      }

      const textX = item.imageUrl ? col1 + 38 : col1;
      doc.fontSize(9).font('Helvetica').fillColor(TEXT_DARK);
      doc.text(item.name, textX, y + 14, { width: col2 - textX - 8 });
      doc.text(String(item.qty), col2, y + 14);
      doc.text(`${item.unitPrice.toFixed(2)} €`, col3, y + 14);
      doc.text(
        `${new Decimal(item.qty).times(item.unitPrice).toDecimalPlaces(2).toFixed(2)} €`,
        col4,
        y + 14,
      );
      y += ROW_HEIGHT;
    }

    // Table bottom border
    doc
      .moveTo(50, y)
      .lineTo(doc.page.width - 50, y)
      .strokeColor(BORDER_COLOR)
      .lineWidth(0.5)
      .stroke();
    y += 10;

    // Customer notes
    if (data.customerNotes) {
      doc
        .fontSize(10)
        .font('Helvetica-Bold')
        .fillColor(BRAND_PRIMARY)
        .text('Notas del Cliente', 50, y);
      y += 14;
      doc
        .fontSize(9)
        .font('Helvetica')
        .fillColor(TEXT_DARK)
        .text(data.customerNotes, 60, y, { width: doc.page.width - 120 });
      y += 22;
    }

    // Total box
    const totalsX = 380;
    doc
      .rect(totalsX - 10, y, doc.page.width - 50 - totalsX + 10, 28)
      .fillAndStroke(BRAND_ACCENT, BRAND_ACCENT);
    doc
      .fontSize(14)
      .font('Helvetica-Bold')
      .fillColor('#ffffff')
      .text(`TOTAL: ${data.totalAmount.toFixed(2)} €`, totalsX, y + 7);
    y += 42;

    // Payment terms
    y = this.addPaymentTerms(doc, y);

    // Signature
    this.addSignature(doc, y);

    this.addFooter(doc);
    return this.docToBuffer(doc);
  }

  // ────────────────────────────────────────────────────────
  //  BUDGET PREVIEW PDF (visual 1:1 con el preview del front)
  //  Renderiza la plantilla HTML tailwind via Puppeteer + Chromium
  // ────────────────────────────────────────────────────────

  /**
   * Genera el PDF del presupuesto final renderizando un HTML idéntico al preview
   * de `marta-presupuestos`. Usa Puppeteer con Chromium real — soporta oklch,
   * color-mix, backdrop-filter y el gradient de marca sin perder fidelidad.
   *
   * Browser pooling: reusa el singleton `PuppeteerBrowserPoolService` para
   * evitar levantar un Chromium por request. Solo la `page` se crea/destruye
   * por llamada.
   *
   * Zero CDN: el template embebe todos los estilos inline — no depende de
   * `cdn.tailwindcss.com` ni de Google Fonts para renderizar correctamente.
   * Con `networkidle2` + 15s basta incluso si la red está lenta.
   */
  async generateBudgetPreviewPdf(data: BudgetPreviewData): Promise<Buffer> {
    this.logger.info(`Generating budget preview PDF (${data.items.length} items)`);
    const html = renderBudgetPreviewHtml(data);

    const page = await this.browserPool.acquirePage();
    try {
      await page.setViewport({ width: 860, height: 1200, deviceScaleFactor: 2 });

      try {
        await page.setContent(html, { waitUntil: 'networkidle2', timeout: 15_000 });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(`Puppeteer setContent failed: ${message}`);
        throw new InternalServerErrorException('No se pudo cargar el HTML del presupuesto.');
      }

      // Garantiza que las fuentes hayan terminado de cargar antes de rasterizar.
      // Con Tailwind inline + system-font fallback esto es casi instantáneo.
      await page.evaluateHandle('document.fonts.ready');

      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        margin: { top: '0', right: '0', bottom: '0', left: '0' },
      });

      // Puppeteer devuelve Uint8Array; lo normalizamos a Buffer para el resto del pipeline.
      return Buffer.from(pdfBytes);
    } catch (err) {
      if (err instanceof InternalServerErrorException) {
        throw err;
      }
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Puppeteer PDF render failed: ${message}`);
      throw new InternalServerErrorException('No se pudo generar el PDF del presupuesto.');
    } finally {
      try {
        await page.close();
      } catch (closeErr) {
        const closeMsg = closeErr instanceof Error ? closeErr.message : String(closeErr);
        this.logger.warn(`Puppeteer page close warning: ${closeMsg}`);
      }
    }
  }
}
