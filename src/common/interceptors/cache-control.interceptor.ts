import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import type { Response } from 'express';

/**
 * @interceptor CacheControlInterceptor
 * @description Sets Cache-Control headers on public GET responses.
 * - Public GET endpoints: 5 min browser, 10 min CDN, 1 h stale-while-revalidate
 * - Authenticated/admin endpoints: `no-store`
 */
@Injectable()
export class PublicCacheControlInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context.switchToHttp().getResponse<Response>();
    response.setHeader(
      'Cache-Control',
      'public, max-age=300, s-maxage=600, stale-while-revalidate=3600',
    );
    return next.handle();
  }
}

/**
 * @interceptor LongCacheControlInterceptor
 * @description Aggressive caching for rarely-changing data (site config, sitemap, about page).
 * - 1 h browser cache, 1 d CDN cache, 1 d stale-while-revalidate
 */
@Injectable()
export class LongCacheControlInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context.switchToHttp().getResponse<Response>();
    response.setHeader(
      'Cache-Control',
      'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
    );
    return next.handle();
  }
}

@Injectable()
export class NoCacheCacheControlInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context.switchToHttp().getResponse<Response>();
    response.setHeader('Cache-Control', 'no-store');
    return next.handle();
  }
}
