import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { AuditService } from '../../common/services/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { CreateOrderDto } from './dto/create-order.dto';
import type { DbOrder } from '../../common/interfaces/database.interfaces';
import { CouponsService } from '../coupons/coupons.service';
import { PdfService } from '../pdf/pdf.service';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';
import {
  sanitizeOrder,
  sanitizeOrders,
  SanitizedOrder,
} from '../../common/utils/sanitize-response';
import Stripe from 'stripe';

interface OrderItemWithDetails {
  id: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  created_at: string;
  products: {
    name: string;
    images: string[];
  } | null;
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);
  private stripe: Stripe | null;

  private readonly VALID_TRANSITIONS: Record<string, string[]> = {
    pending: ['paid', 'cancelled'],
    paid: ['processing'],
    processing: ['shipped'],
    shipped: ['delivered'],
  };

  constructor(
    private readonly configService: ConfigService,
    private readonly supabaseService: SupabaseService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly pdfService: PdfService,
    private readonly couponsService: CouponsService,
  ) {
    const stripeKey = this.configService.get<string>('STRIPE_SECRET_KEY');
    this.stripe = stripeKey
      ? new Stripe(stripeKey, {
          apiVersion: '2025-02-24-preview' as Stripe.LatestApiVersion,
        })
      : null;
    if (!this.stripe) {
      this.logger.warn(
        'STRIPE_SECRET_KEY not set — payment features are disabled',
      );
    }
  }

  /**
   * Creates a PaymentIntent for an EXISTING order.
   * Amount is calculated SERVER-SIDE from the order, never from the client.
   */
  async createPaymentIntentForOrder(
    orderId: string,
    userId: string,
  ): Promise<string> {
    if (!this.stripe) {
      throw new InternalServerErrorException(
        'El servicio de pagos no está configurado',
      );
    }
    const client = this.supabaseService.getAdminClient();

    // 1. Verify order exists and belongs to user
    const { data: order, error: orderError } = await client
      .from('orders')
      .select('id, total_amount, payment_intent_id, status')
      .eq('id', orderId)
      .eq('user_id', userId)
      .single();

    if (orderError || !order)
      throw new NotFoundException('Orden no encontrada');
    if (order.payment_intent_id) {
      // Idempotency: return existing payment intent
      const existing = await this.stripe.paymentIntents.retrieve(
        order.payment_intent_id,
      );
      return existing.client_secret as string;
    }
    if (order.status !== 'pending')
      throw new BadRequestException('La orden ya fue procesada');

    // 2. Create payment intent with server-calculated amount
    try {
      const paymentIntent = await this.stripe.paymentIntents.create({
        amount: Math.round(order.total_amount * 100),
        currency: 'eur',
        automatic_payment_methods: { enabled: true },
        // NOTE: userId intentionally excluded from metadata to avoid leaking internal IDs in Stripe logs.
        // User ownership is verified server-side via the orders table (user_id column).
        metadata: { orderId: order.id },
      });

      // 3. Store payment_intent_id for idempotency
      await client
        .from('orders')
        .update({ payment_intent_id: paymentIntent.id })
        .eq('id', orderId);

      return paymentIntent.client_secret as string;
    } catch (error) {
      this.logger.error(
        'Stripe Error:',
        error instanceof Error ? error.message : 'Unknown',
      );
      throw new InternalServerErrorException(
        'Error al procesar la pasarela de pago',
      );
    }
  }

  /**
   * Guarda la orden en Supabase. Precios calculados SERVER-SIDE desde la DB.
   * Soporta idempotencia: si se envía un idempotency_key ya existente,
   * devuelve la orden original sin crear una nueva.
   */
  async saveOrder(
    dto: CreateOrderDto,
    userId: string,
  ): Promise<SanitizedOrder> {
    const client = this.supabaseService.getAdminClient();
    const idempotencyKey = dto.idempotency_key ?? randomUUID();

    // 0. Idempotency check: devolver orden existente si el key ya fue usado
    const { data: existingOrder } = await client
      .from('orders')
      .select(
        'id, user_id, full_name, email, phone, address, total_amount, discount_amount, status, payment_intent_id, tracking_number, updated_at, created_at',
      )
      .eq('idempotency_key', idempotencyKey)
      .eq('user_id', userId)
      .maybeSingle();

    if (existingOrder) {
      this.logger.log(
        `Idempotent order request: returning existing order id=${existingOrder.id} for key=${idempotencyKey}`,
      );
      return sanitizeOrder(existingOrder as DbOrder);
    }

    // 1. Fetch real prices from database
    const productIds = dto.items.map((i) => i.productId);
    const { data: products, error: productsError } = await client
      .from('products')
      .select('id, price')
      .in('id', productIds);

    if (productsError || !products)
      throw new InternalServerErrorException('Error fetching products');

    const priceMap = new Map(products.map((p) => [p.id, p.price]));

    // Verify all products exist
    for (const item of dto.items) {
      if (!priceMap.has(item.productId)) {
        throw new BadRequestException(
          `Producto ${item.productId} no encontrado`,
        );
      }
    }

    // 2. Calculate total server-side
    let subtotal = dto.items.reduce(
      (acc, item) => acc + (priceMap.get(item.productId) ?? 0) * item.quantity,
      0,
    );

    // Apply Premium wrap charge
    if (dto.wants_gift_wrap) {
      subtotal += 3.5;
    }

    // 3. Apply coupon if provided
    let discountAmount = 0;
    let couponId: string | null = null;
    if (dto.couponCode) {
      const coupon = await this.couponsService.validateCoupon(
        dto.couponCode,
        subtotal,
      );
      couponId = coupon.id;

      if (coupon.discount_type === 'percentage') {
        discountAmount =
          Math.round(subtotal * (coupon.discount_value / 100) * 100) / 100;
      } else {
        discountAmount = Math.min(coupon.discount_value, subtotal);
      }
    }

    const totalAmount = Math.max(subtotal - discountAmount, 0);

    // 4. Insert order
    const metadata: Record<string, unknown> = {
      gift_wrap: dto.wants_gift_wrap ?? false,
      multimedia_qr_url: dto.multimedia_qr_url ?? null,
      source: 'web',
    };

    const insertData: Record<string, unknown> = {
      user_id: userId,
      full_name: `${dto.firstName} ${dto.lastName}`,
      email: dto.email,
      phone: dto.phone,
      address: dto.address,
      total_amount: totalAmount,
      discount_amount: discountAmount,
      status: 'pending',
      metadata: metadata,
      idempotency_key: idempotencyKey,
    };

    if (dto.notes) {
      insertData.customer_notes = dto.notes;
    }

    if (dto.couponCode) {
      insertData.coupon_code = dto.couponCode;
    }
    if (dto.billingAddress) {
      insertData.billing_address = dto.billingAddress;
    }
    if (dto.shippingAddress) {
      insertData.shipping_address = dto.shippingAddress;
    }
    if (dto.gift_message) {
      insertData.gift_message = dto.gift_message;
    }

    const { data: order, error: orderError } = await client
      .from('orders')
      .insert(insertData)
      .select(
        'id, user_id, full_name, email, phone, address, total_amount, discount_amount, coupon_code, billing_address, shipping_address, status, customer_notes, gift_message, payment_intent_id, tracking_number, invoice_pdf_url, metadata, updated_at, created_at',
      )
      .single();

    if (orderError) throw new InternalServerErrorException(orderError.message);

    // 5. Increment coupon uses after successful order insert
    if (couponId) {
      const { data: currentCoupon } = await client
        .from('coupons')
        .select('current_uses')
        .eq('id', couponId)
        .single();
      if (currentCoupon) {
        await client
          .from('coupons')
          .update({ current_uses: (currentCoupon.current_uses ?? 0) + 1 })
          .eq('id', couponId);
      }
    }

    // 6. Insert items with SERVER-SIDE prices
    const itemsToInsert = dto.items.map((item) => ({
      order_id: (order as DbOrder).id,
      product_id: item.productId,
      quantity: item.quantity,
      unit_price: priceMap.get(item.productId) ?? 0,
    }));

    const { error: itemsError } = await client
      .from('order_items')
      .insert(itemsToInsert);
    if (itemsError) throw new InternalServerErrorException(itemsError.message);

    // Decrement stock for each ordered product (atomic, floors at 0)
    await Promise.all(
      dto.items.map((item) =>
        client.rpc('decrement_stock', {
          p_product_id: item.productId,
          p_amount: item.quantity,
        }),
      ),
    );

    this.logger.log(
      `Order created: id=${(order as DbOrder).id}, amount=${totalAmount} EUR, items=${dto.items.length}`,
    );

    return sanitizeOrder(order as DbOrder);
  }

  /**
   * @deprecated Use findByUserIdPaginated instead — this method fetches without a mandatory limit.
   * Kept for internal use only. MAX 100 rows enforced to prevent runaway queries.
   */
  async findByUserId(
    userId: string,
    options: { page?: number; limit?: number } = {},
  ): Promise<SanitizedOrder[]> {
    const client = this.supabaseService.getAdminClient();
    const limit = Math.min(options.limit ?? 20, 100);
    const page = options.page ?? 1;
    const offset = (page - 1) * limit;

    const { data, error } = await client
      .from('orders')
      .select(
        'id, user_id, full_name, email, phone, address, total_amount, discount_amount, status, payment_intent_id, tracking_number, updated_at, created_at',
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) throw new InternalServerErrorException(error.message);
    return sanitizeOrders(data as DbOrder[]);
  }

  /**
   * Handle successful payment via Stripe webhook.
   * Idempotent: checks current status before updating.
   */
  async handlePaymentSuccess(paymentIntentId: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();

    const { data: order, error } = await client
      .from('orders')
      .select('id, status, email, full_name, total_amount')
      .eq('payment_intent_id', paymentIntentId)
      .single();

    if (error || !order) {
      this.logger.warn(`No order found for payment_intent: ${paymentIntentId}`);
      return;
    }

    // Idempotency: don't update if already paid or further
    if (order.status !== 'pending') {
      this.logger.log(
        `Order ${order.id} already in status: ${order.status}, skipping`,
      );
      return;
    }

    const { error: updateError } = await client
      .from('orders')
      .update({ status: 'paid' })
      .eq('id', order.id);

    if (updateError) {
      this.logger.error(
        `Failed to update order ${order.id}: ${updateError.message}`,
      );
      return;
    }

    this.logger.log(
      `Payment succeeded: orderId=${order.id}, amount=${order.total_amount} EUR`,
    );

    // Send order confirmation email
    const { data: items } = await client
      .from('order_items')
      .select('quantity, unit_price, products(name, images)')
      .eq('order_id', order.id);

    // Fetch customer_notes for the PDF
    const { data: orderFull } = await client
      .from('orders')
      .select('customer_notes')
      .eq('id', order.id)
      .single();
    const customerNotes = orderFull?.customer_notes ?? undefined;

    interface OrderItemWithProduct {
      quantity: number;
      unit_price: number;
      products: { name: string; images?: string[] } | null;
    }

    const emailItems = ((items as unknown as OrderItemWithProduct[]) ?? []).map(
      (i) => ({
        name: i.products?.name ?? 'Product',
        quantity: i.quantity,
        price: i.unit_price * i.quantity,
        imageUrl: i.products?.images?.[0] ?? undefined,
      }),
    );

    // Generate order summary PDF, upload, update order, and send email with PDF
    setImmediate(() => {
      this.pdfService
        .generateOrderSummaryPdf({
          clientName: order.full_name,
          clientEmail: order.email,
          orderNumber: order.id.slice(0, 8).toUpperCase(),
          items: emailItems.map((i) => ({
            name: i.name,
            qty: i.quantity,
            unitPrice: i.price / i.quantity,
            imageUrl: i.imageUrl,
          })),
          totalAmount: order.total_amount,
          customerNotes,
          date: new Date().toLocaleDateString('es-ES'),
        })
        .then(async (pdfBuffer) => {
          // Upload PDF to storage
          const filePath = `order-pdfs/${order.id}.pdf`;
          const { error: uploadError } = await client.storage
            .from('budgets')
            .upload(filePath, pdfBuffer, {
              contentType: 'application/pdf',
              upsert: true,
            });

          if (uploadError) {
            this.logger.error(`Order PDF upload error: ${uploadError.message}`);
            return;
          }

          // Update order with the storage path (not a signed URL — it would expire)
          await client
            .from('orders')
            .update({ invoice_pdf_url: filePath })
            .eq('id', order.id);

          // Send confirmation email with PDF attached
          await this.notificationsService.sendOrderConfirmationWithPdf(
            order.email,
            order.full_name,
            order.id,
            order.total_amount,
            emailItems,
            pdfBuffer,
          );
        })
        .catch((e: unknown) =>
          this.logger.error(
            `Order PDF generation error: ${e instanceof Error ? e.message : String(e)}`,
          ),
        );
    });

    // Also send the standard email immediately (non-PDF version as fallback)
    this.notificationsService
      .sendOrderConfirmation(
        order.email,
        order.full_name,
        order.id,
        order.total_amount,
        emailItems,
      )
      .catch((e) => this.logger.error(`Email error: ${e}`));

    // Notify admin of new paid order
    this.notificationsService
      .sendAdminNewOrder(
        order.full_name,
        order.id,
        order.total_amount,
        emailItems,
      )
      .catch((e) => this.logger.error(`Admin notification error: ${e}`));
  }

  async handlePaymentFailure(paymentIntentId: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();

    const { data: order, error } = await client
      .from('orders')
      .select('id, status, email, full_name')
      .eq('payment_intent_id', paymentIntentId)
      .single();

    if (error || !order) {
      this.logger.warn(`No order found for payment_intent: ${paymentIntentId}`);
      return;
    }

    if (order.status !== 'pending') return;

    await client
      .from('orders')
      .update({ status: 'cancelled' })
      .eq('id', order.id);

    this.logger.error(
      `Payment failed: orderId=${order.id}, paymentIntent=${paymentIntentId}`,
    );

    // Notify customer of the failed payment
    this.notificationsService
      .sendPaymentFailed(order.email, order.full_name, order.id)
      .catch((e) => this.logger.error(`Payment-failed email error: ${e}`));
  }

  /**
   * Handle successful payment for a budget via Stripe webhook.
   * Updates design_proposal status to 'in_progress'.
   */
  async handleBudgetPaymentSuccess(paymentIntentId: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();

    const { data: budget, error } = await client
      .from('design_proposals')
      .select('id, status, title')
      .eq('payment_intent_id', paymentIntentId)
      .single();

    if (error || !budget) {
      this.logger.warn(
        `No budget found for payment_intent: ${paymentIntentId}`,
      );
      return;
    }

    if (budget.status !== 'accepted') {
      this.logger.log(
        `Budget ${budget.id} already in status: ${budget.status}, skipping`,
      );
      return;
    }

    const { error: updateError } = await client
      .from('design_proposals')
      .update({ status: 'in_progress' })
      .eq('id', budget.id);

    if (updateError) {
      this.logger.error(
        `Failed to update budget ${budget.id}: ${updateError.message}`,
      );
      return;
    }

    this.logger.log(
      `Budget payment succeeded: budgetId=${budget.id} → in_progress`,
    );
  }

  /**
   * Handle successful Checkout Session payment for a budget.
   * Called when user pays via Stripe hosted checkout (HMAC email link flow).
   */
  async handleBudgetCheckoutSuccess(budgetId: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();

    const { data: budget, error } = await client
      .from('design_proposals')
      .select('id, status')
      .eq('id', budgetId)
      .single();

    if (error || !budget) {
      this.logger.warn(`No budget found for checkout: budgetId=${budgetId}`);
      return;
    }

    if (budget.status !== 'accepted') {
      this.logger.log(
        `Budget ${budget.id} already in status: ${budget.status}, skipping`,
      );
      return;
    }

    await client
      .from('design_proposals')
      .update({ status: 'in_progress' })
      .eq('id', budget.id);

    this.logger.log(
      `Budget checkout paid: budgetId=${budget.id} → in_progress`,
    );
  }

  async findByUserIdPaginated(
    userId: string,
    pagination: PaginationDto,
  ): Promise<PaginatedResponse<SanitizedOrder>> {
    const client = this.supabaseService.getAdminClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { count } = await client
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);

    const { data, error } = await client
      .from('orders')
      .select(
        'id, user_id, full_name, email, phone, address, total_amount, discount_amount, status, payment_intent_id, tracking_number, updated_at, created_at',
      )
      .eq('user_id', userId)
      .order(pagination.sortBy ?? 'created_at', {
        ascending: pagination.sortOrder === 'asc',
      })
      .range(from, to);

    if (error) throw new InternalServerErrorException(error.message);

    const total = count ?? 0;
    return {
      data: sanitizeOrders(data as DbOrder[]),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOrderById(
    orderId: string,
    userId: string,
  ): Promise<
    SanitizedOrder & {
      items: Omit<OrderItemWithDetails, 'products'>[];
    }
  > {
    const client = this.supabaseService.getAdminClient();

    const { data: order, error } = await client
      .from('orders')
      .select(
        'id, user_id, full_name, email, phone, address, total_amount, discount_amount, status, payment_intent_id, tracking_number, updated_at, created_at',
      )
      .eq('id', orderId)
      .eq('user_id', userId)
      .single();

    if (error || !order) throw new NotFoundException('Orden no encontrada');

    const { data: items } = await client
      .from('order_items')
      .select(
        'id, product_id, quantity, unit_price, created_at, products(name, images)',
      )
      .eq('order_id', orderId);

    const sanitizedOrder = sanitizeOrder(order as DbOrder);
    const sanitizedItems = (
      (items as unknown as OrderItemWithDetails[]) ?? []
    ).map(({ products: _, ...item }) => item);
    return {
      ...sanitizedOrder,
      items: sanitizedItems,
    };
  }

  async updateOrderStatus(
    orderId: string,
    newStatus: string,
    trackingNumber?: string,
  ): Promise<SanitizedOrder> {
    const client = this.supabaseService.getAdminClient();

    const { data: order, error } = await client
      .from('orders')
      .select('id, status, email, full_name')
      .eq('id', orderId)
      .single();

    if (error || !order) throw new NotFoundException('Orden no encontrada');

    const allowed = this.VALID_TRANSITIONS[order.status] ?? [];
    if (!allowed.includes(newStatus)) {
      throw new BadRequestException(
        `Transición inválida: ${order.status} → ${newStatus}`,
      );
    }

    const updateData: Partial<DbOrder> = {
      status: newStatus as DbOrder['status'],
    };
    if (trackingNumber) updateData.tracking_number = trackingNumber;

    const { data: updated, error: updateError } = await client
      .from('orders')
      .update(updateData)
      .eq('id', orderId)
      .select(
        'id, user_id, full_name, email, phone, address, total_amount, discount_amount, status, payment_intent_id, tracking_number, updated_at, created_at',
      )
      .single();

    if (updateError)
      throw new InternalServerErrorException(updateError.message);

    await this.auditService.log(
      'admin',
      `order_status_${newStatus}`,
      'orders',
      orderId,
      { status: order.status },
      { status: newStatus, tracking_number: trackingNumber },
    );

    // Send email notifications based on status change
    if (newStatus === 'processing') {
      this.notificationsService
        .sendOrderReady(order.email, order.full_name, orderId)
        .catch((e) => this.logger.error(`Email error: ${e}`));
    }
    if (newStatus === 'shipped') {
      this.notificationsService
        .sendOrderShipped(order.email, order.full_name, orderId, trackingNumber)
        .catch((e) => this.logger.error(`Email error: ${e}`));
    }
    if (newStatus === 'delivered') {
      this.notificationsService
        .sendOrderDelivered(order.email, order.full_name, orderId)
        .catch((e) => this.logger.error(`Email error: ${e}`));
    }

    return sanitizeOrder(updated as DbOrder);
  }

  async findAllOrdersPaginated(
    pagination: PaginationDto,
    status?: string,
  ): Promise<PaginatedResponse<SanitizedOrder>> {
    const client = this.supabaseService.getAdminClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let countQuery = client
      .from('orders')
      .select('id', { count: 'exact', head: true });
    let dataQuery = client
      .from('orders')
      .select(
        'id, user_id, full_name, email, phone, address, total_amount, discount_amount, status, payment_intent_id, tracking_number, updated_at, created_at',
      );

    if (status) {
      countQuery = countQuery.eq('status', status);
      dataQuery = dataQuery.eq('status', status);
    }

    const { count } = await countQuery;
    const { data, error } = await dataQuery
      .order(pagination.sortBy ?? 'created_at', {
        ascending: pagination.sortOrder === 'asc',
      })
      .range(from, to);

    if (error) throw new InternalServerErrorException(error.message);

    const total = count ?? 0;
    return {
      data: sanitizeOrders(data as DbOrder[]),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Genera el contenido CSV de todos los pedidos para exportación.
   * Incluye BOM UTF-8 para compatibilidad con Excel.
   */
  async exportOrdersCsv(): Promise<string> {
    const client = this.supabaseService.getAdminClient();
    const { data: orders, error } = await client
      .from('orders')
      .select(
        'id, status, total_amount, created_at, full_name, email, phone, address',
      )
      .order('created_at', { ascending: false });

    if (error) {
      this.logger.error(`Error exporting orders CSV: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al exportar los pedidos. Intentá de nuevo.',
      );
    }

    const rows = [
      [
        'ID',
        'Estado',
        'Total',
        'Fecha',
        'Cliente',
        'Email',
        'Teléfono',
        'Dirección',
      ].join(','),
      ...(orders ?? []).map((o) =>
        [
          o.id,
          o.status,
          o.total_amount,
          new Date(o.created_at as string).toLocaleDateString('es-ES'),
          o.full_name || '',
          o.email || '',
          o.phone || '',
          o.address || '',
        ]
          .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
          .join(','),
      ),
    ].join('\n');

    return '\uFEFF' + rows;
  }
}
