import { Module } from '@nestjs/common';
import { OrdersController } from './orders.controller';
import { WebhookController } from './webhook.controller';
import { OrdersService } from './orders.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [OrdersController, WebhookController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
