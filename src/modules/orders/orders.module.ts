import { Module } from '@nestjs/common';
import { OrdersController } from './orders.controller';
import { WebhookController } from './webhook.controller';
import { OrdersService } from './orders.service';
import { AuthModule } from '../auth/auth.module';
import { CouponsModule } from '../coupons/coupons.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [AuthModule, CouponsModule, NotificationsModule],
  controllers: [OrdersController, WebhookController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
