import { Module } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { ProductsFacade } from './products.facade';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    AuthModule,
    CacheModule.register({
      ttl: 300_000, // 5 minutes default TTL (in ms)
      max: 100, // max entries in cache
    }),
  ],
  controllers: [ProductsController],
  providers: [ProductsService, ProductsFacade],
  exports: [ProductsService],
})
export class ProductsModule {}
