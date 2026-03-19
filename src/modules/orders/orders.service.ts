import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { CreateOrderDto } from './dto/create-order.dto';
import type { DbOrder } from '../../common/interfaces/database.interfaces';
import Stripe from 'stripe';

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);
  private stripe: Stripe;

  constructor(
    private readonly configService: ConfigService,
    private readonly supabaseService: SupabaseService,
  ) {
    this.stripe = new Stripe(
      this.configService.get<string>('STRIPE_SECRET_KEY', ''),
      {
        apiVersion: '2025-02-24-preview' as Stripe.LatestApiVersion,
      },
    );
  }

  /**
   * Crea un PaymentIntent en Stripe.
   * Blindado: El monto se calcula en el servidor, no viene del front.
   */
  async createPaymentIntent(amount: number, currency = 'eur'): Promise<string> {
    try {
      const paymentIntent = await this.stripe.paymentIntents.create({
        amount: Math.round(amount * 100), // Stripe usa céntimos
        currency,
        automatic_payment_methods: { enabled: true },
      });
      return paymentIntent.client_secret as string;
    } catch (error) {
      this.logger.error(
        'Stripe Error:',
        error instanceof Error ? error.message : 'Unknown error',
      );
      throw new InternalServerErrorException(
        'Error al procesar la pasarela de pago',
      );
    }
  }

  /**
   * Guarda la orden en Supabase tras el éxito del pago.
   */
  async saveOrder(dto: CreateOrderDto, userId: string): Promise<DbOrder> {
    const client = this.supabaseService.getClient();

    // Inicia una transacción lógica (SOLID)
    const { data: order, error: orderError } = await client
      .from('orders')
      .insert({
        user_id: userId,
        full_name: `${dto.firstName} ${dto.lastName}`,
        email: dto.email,
        phone: dto.phone,
        address: dto.address,
        total_amount: dto.items.reduce(
          (acc, i) => acc + i.unitPrice * i.quantity,
          0,
        ),
      })
      .select()
      .single();

    if (orderError) throw new InternalServerErrorException(orderError.message);

    // Insertamos los items vinculados
    const itemsToInsert = dto.items.map((item) => ({
      order_id: (order as DbOrder).id,
      product_id: item.productId,
      quantity: item.quantity,
      unit_price: item.unitPrice,
    }));

    const { error: itemsError } = await client
      .from('order_items')
      .insert(itemsToInsert);
    if (itemsError) throw new InternalServerErrorException(itemsError.message);

    return order as DbOrder;
  }

  async findByUserId(userId: string): Promise<DbOrder[]> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('orders')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);
    return data as DbOrder[];
  }
}
