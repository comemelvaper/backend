import { Module } from '@nestjs/common';
import { OrdersController } from './orders.controller';
import { WebhookController } from './webhook.controller';
import { OrdersService } from './orders.service';
import { StockRecoveryService } from './stock-recovery.service';
import { AuthModule } from '../auth/auth.module';
import { CouponsModule } from '../coupons/coupons.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuditService } from '../../common/services/audit.service';
import { SupabaseModule } from '../../common/supabase/supabase.module';

@Module({
  imports: [AuthModule, CouponsModule, NotificationsModule, SupabaseModule],
  controllers: [OrdersController, WebhookController],
  providers: [OrdersService, StockRecoveryService, AuditService],
  exports: [OrdersService],
})
export class OrdersModule {}
