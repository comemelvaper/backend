import { Module } from '@nestjs/common';
import { CostProductsController } from './cost-products.controller';
import { CostProductsService } from './cost-products.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [CostProductsController],
  providers: [CostProductsService],
  exports: [CostProductsService],
})
export class CostProductsModule {}
