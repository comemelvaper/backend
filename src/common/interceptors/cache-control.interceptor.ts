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
 * @description Sets Cache-Control headers on product GET responses.
 * - Public GET endpoints: `public, max-age=300` (5 min)
 * - Authenticated/admin endpoints: `no-store`
 */
@Injectable()
export class PublicCacheControlInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context.switchToHttp().getResponse<Response>();
    response.setHeader(
      'Cache-Control',
      'public, max-age=60, s-maxage=300, stale-while-revalidate=300',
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
