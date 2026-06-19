import { Injectable, Inject } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Cache } from 'cache-manager';

interface MutationPayload {
  action: 'create' | 'update' | 'delete';
  id: string;
}

/**
 * Listens to domain mutation events and resets the global NestJS cache.
 * This ensures that any cached responses containing stale product or portfolio
 * data are evicted immediately after a mutation, regardless of their TTL.
 *
 * Note: ProductsService already performs fine-grained cache key invalidation
 * inline; this listener provides a secondary safety net and a single place
 * to add cross-cutting cache logic in the future.
 */
@Injectable()
export class CacheInvalidationListener {
  constructor(
    @InjectPinoLogger(CacheInvalidationListener.name)
    private readonly logger: PinoLogger,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  @OnEvent('products.mutated')
  async handleProductMutated(payload: MutationPayload): Promise<void> {
    this.logger.info(
      `Cache invalidation triggered by products.mutated — action: ${payload.action}, id: ${payload.id}`,
    );
    await this.cacheManager.clear();
  }

  @OnEvent('portfolio.mutated')
  async handlePortfolioMutated(payload: MutationPayload): Promise<void> {
    this.logger.info(
      `Cache invalidation triggered by portfolio.mutated — action: ${payload.action}, id: ${payload.id}`,
    );
    await this.cacheManager.clear();
  }
}
