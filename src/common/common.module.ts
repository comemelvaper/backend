import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ImageOptimizationInterceptor } from './interceptors/image-optimization.interceptor';

/**
 * CommonModule — aggregates cross-cutting providers consumed by feature modules.
 *
 * Currently exports:
 *  - ImageOptimizationInterceptor — route-level per @UseInterceptors(...) on upload endpoints.
 *    Requires ConfigService (IMAGE_OPTIMIZATION_ENABLED env flag) and Reflector (injected by Nest).
 *
 * Feature modules that use @UseInterceptors(ImageOptimizationInterceptor) MUST import CommonModule.
 */
@Module({
  imports: [ConfigModule],
  providers: [ImageOptimizationInterceptor],
  exports: [ImageOptimizationInterceptor],
})
export class CommonModule {}
