import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import Stripe from 'stripe';
import Decimal from 'decimal.js';

@Injectable()
export class BudgetsStripeService {
  public readonly stripe: Stripe | null;

  constructor(
    @InjectPinoLogger(BudgetsStripeService.name)
    private readonly logger: PinoLogger,
    private readonly configService: ConfigService,
  ) {
    const stripeKey = this.configService.get<string>('STRIPE_SECRET_KEY');
    this.stripe = stripeKey
      ? new Stripe(stripeKey, {
          apiVersion: '2025-02-24-preview' as Stripe.LatestApiVersion,
        })
      : null;
  }

  async createCheckoutSession(
    proposalId: string,
    budgetRef: string,
    title: string | undefined,
    finalPrice: number,
    clientEmail: string | undefined,
  ): Promise<string | null> {
    if (!this.stripe || finalPrice <= 0) return null;

    try {
      const frontendUrl =
        this.configService.get<string>('FRONTEND_URL') ?? 'https://martasubliarte.com';

      const session = await this.stripe.checkout.sessions.create({
        mode: 'payment',
        line_items: [
          {
            price_data: {
              currency: 'eur',
              product_data: {
                name: `Presupuesto personalizado #${budgetRef}`,
                description: title,
              },
              unit_amount: new Decimal(finalPrice).times(100).toDecimalPlaces(0).toNumber(),
            },
            quantity: 1,
          },
        ],
        customer_email: clientEmail || undefined,
        success_url: `${frontendUrl}/presupuesto-confirmado?status=pagado&budget=${proposalId}`,
        cancel_url: `${frontendUrl}/presupuesto-confirmado?status=presupuesto-aceptado`,
        metadata: { type: 'budget', budgetId: proposalId },
        locale: 'es',
      });

      this.logger.info(`Stripe Checkout Session created for budget ${proposalId}: ${session.id}`);
      return session.url;
    } catch (err) {
      this.logger.error(
        `Stripe error creating Checkout Session for budget ${proposalId}: ${
          err instanceof Error ? err.message : 'Unknown'
        }`,
      );
      return null;
    }
  }

  async createPaymentIntent(
    proposalId: string,
    finalPrice: number,
    clientEmail: string,
    clientName: string,
  ): Promise<{ id: string; client_secret: string } | null> {
    if (!this.stripe || finalPrice <= 0) return null;

    try {
      const paymentIntent = await this.stripe.paymentIntents.create({
        amount: new Decimal(finalPrice).times(100).toDecimalPlaces(0).toNumber(),
        currency: 'eur',
        automatic_payment_methods: { enabled: true },
        metadata: {
          type: 'budget',
          budgetId: proposalId,
          clientEmail,
          clientName,
        },
      });

      return {
        id: paymentIntent.id,
        client_secret: paymentIntent.client_secret ?? '',
      };
    } catch (err) {
      this.logger.error(
        `Stripe error creating PaymentIntent for budget ${proposalId}: ${
          err instanceof Error ? err.message : 'Unknown'
        }`,
      );
      return null;
    }
  }
}
