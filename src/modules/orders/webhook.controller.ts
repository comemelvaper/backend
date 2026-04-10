import { Controller, Post, Req, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags, ApiExcludeEndpoint } from '@nestjs/swagger';
import type { Request } from 'express';
import Stripe from 'stripe';
import { OrdersService } from './orders.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

interface RawBodyRequest {
  headers: Request['headers'];
  rawBody?: Buffer;
}

@ApiTags('Webhook')
@Controller('webhook')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);
  private stripe: Stripe | null;
  private webhookSecret: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly ordersService: OrdersService,
    private readonly supabaseService: SupabaseService,
  ) {
    const stripeKey = this.configService.get<string>('STRIPE_SECRET_KEY');
    this.stripe = stripeKey
      ? new Stripe(stripeKey, {
          apiVersion: '2025-02-24-preview' as Stripe.LatestApiVersion,
        })
      : null;
    this.webhookSecret =
      this.configService.get<string>('STRIPE_WEBHOOK_SECRET') ?? '';
    if (!this.stripe) {
      this.logger.warn(
        'STRIPE_SECRET_KEY not set — webhook endpoint is disabled',
      );
    }
    if (this.stripe && !this.webhookSecret) {
      this.logger.warn(
        'STRIPE_WEBHOOK_SECRET not set — webhook signature verification will fail',
      );
    }
  }

  @Post('stripe')
  @ApiExcludeEndpoint()
  async handleStripeWebhook(
    @Req() req: RawBodyRequest,
  ): Promise<{ received: boolean }> {
    if (!this.stripe) {
      this.logger.warn('Webhook received but Stripe is not configured');
      return { received: false };
    }

    const sig = req.headers['stripe-signature'] as string;
    const rawBody = req.rawBody;

    if (!rawBody || !sig) {
      this.logger.warn('Webhook missing signature or body');
      return { received: false };
    }

    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(
        rawBody,
        sig,
        this.webhookSecret,
      );
    } catch (err) {
      this.logger.error(
        `Webhook signature verification failed: ${(err as Error).message}`,
      );
      return { received: false };
    }

    const eventAge = Date.now() / 1000 - event.created;
    if (eventAge > 300) {
      // 5 minutes
      this.logger.warn('Stale webhook event rejected');
      return { received: true };
    }

    // Idempotency: skip events already processed
    const adminClient = this.supabaseService.getAdminClient();
    const { data: existingEvent } = await adminClient
      .from('webhook_events')
      .select('id')
      .eq('stripe_event_id', event.id)
      .maybeSingle();

    if (existingEvent) {
      this.logger.log(`Webhook ${event.id} ya procesado, ignorando`);
      return { received: true };
    }

    // Registrar el evento ANTES de procesarlo para garantizar idempotencia
    const { error: insertError } = await adminClient
      .from('webhook_events')
      .insert({
        stripe_event_id: event.id,
        event_type: event.type,
        payload: event,
      });

    if (insertError) {
      this.logger.error(
        `Error al registrar webhook event ${event.id}: ${insertError.message}`,
      );
      // No abortamos: el evento debe procesarse aunque falle el registro
    }

    switch (event.type) {
      case 'payment_intent.succeeded': {
        const paymentIntent = event.data.object as Stripe.PaymentIntent;
        if (paymentIntent.metadata?.type === 'budget') {
          await this.ordersService.handleBudgetPaymentSuccess(paymentIntent.id);
          this.logger.log(`Budget payment succeeded (PI): ${paymentIntent.id}`);
        } else {
          await this.ordersService.handlePaymentSuccess(paymentIntent.id);
          this.logger.log(`Order payment succeeded: ${paymentIntent.id}`);
        }
        break;
      }
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.metadata?.type === 'budget' && session.metadata.budgetId) {
          await this.ordersService.handleBudgetCheckoutSuccess(
            session.metadata.budgetId,
          );
          this.logger.log(
            `Budget checkout completed: ${session.metadata.budgetId}`,
          );
        }
        break;
      }
      case 'payment_intent.payment_failed': {
        const paymentIntent = event.data.object as Stripe.PaymentIntent;
        await this.ordersService.handlePaymentFailure(paymentIntent.id);
        this.logger.warn(`Payment failed: ${paymentIntent.id}`);
        break;
      }
      default:
        this.logger.log(`Unhandled event type: ${event.type}`);
    }

    return { received: true };
  }
}
