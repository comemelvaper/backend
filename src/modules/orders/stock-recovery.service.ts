import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { AuditService } from '../../common/services/audit.service';

@Injectable()
export class StockRecoveryService {
  private readonly logger = new Logger(StockRecoveryService.name);
  private readonly ABANDONED_THRESHOLD_HOURS = 2;

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Cron Job para recuperar stock de carritos abandonados.
   * Se ejecuta cada hora para buscar pedidos 'pending' de más de 2 horas.
   */
  @Cron(CronExpression.EVERY_HOUR)
  async handleStockRecovery(): Promise<void> {
    const adminClient = this.supabaseService.getAdminClient();
    const thresholdDate = new Date();
    thresholdDate.setHours(
      thresholdDate.getHours() - this.ABANDONED_THRESHOLD_HOURS,
    );

    this.logger.log(
      `Iniciando recuperación de stock para pedidos abandonados antes de: ${thresholdDate.toISOString()}`,
    );

    // 1. Buscar pedidos 'pending' antiguos
    const { data: abandonedOrders, error: fetchError } = await adminClient
      .from('orders')
      .select('id, status, created_at')
      .eq('status', 'pending')
      .lt('created_at', thresholdDate.toISOString());

    if (fetchError) {
      this.logger.error(
        `Error recuperando pedidos abandonados: ${fetchError.message}`,
      );
      return;
    }

    if (!abandonedOrders || abandonedOrders.length === 0) {
      this.logger.log('No se encontraron pedidos abandonados para recuperar.');
      return;
    }

    this.logger.log(
      `Procesando ${abandonedOrders.length} pedidos abandonados...`,
    );

    for (const order of abandonedOrders) {
      try {
        await this.recoverStockForOrder(order.id);
      } catch (error) {
        this.logger.error(
          `Error procesando recuperación para pedido ${order.id}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    this.logger.log('Proceso de recuperación de stock finalizado.');
  }

  private async recoverStockForOrder(orderId: string): Promise<void> {
    const adminClient = this.supabaseService.getAdminClient();

    // 1. Iniciar transacción lógica (RPC en Postgres)
    // Primero obtenemos los items
    const { data: items, error: itemsError } = await adminClient
      .from('order_items')
      .select('product_id, quantity')
      .eq('order_id', orderId);

    if (itemsError || !items) {
      throw new Error(
        `Error obteniendo items para pedido ${orderId}: ${itemsError?.message}`,
      );
    }

    // 2. Ejecutar increment_stock para cada item atómicamente
    await Promise.all(
      items.map((item) =>
        adminClient.rpc('increment_stock', {
          p_product_id: item.product_id,
          p_amount: item.quantity,
        }),
      ),
    );

    // 3. Marcar el pedido como cancelado
    const { error: updateError } = await adminClient
      .from('orders')
      .update({ status: 'cancelled' })
      .eq('id', orderId);

    if (updateError) {
      throw new Error(
        `Error cancelando pedido ${orderId}: ${updateError.message}`,
      );
    }

    // 4. Auditoría
    await this.auditService.log(
      'system',
      'stock_recovery_abandoned',
      'orders',
      orderId,
      { status: 'pending' },
      { status: 'cancelled', recovered_items: items.length },
    );

    this.logger.log(
      `Stock recuperado y pedido ${orderId} cancelado por inactividad.`,
    );
  }
}
