import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import type { Request } from 'express';

const SLOW_THRESHOLD_MS = 500;

/**
 * Performance Interceptor
 *
 * Measures request duration and logs a warning for slow API calls (>500ms).
 * Includes method, URL, duration, and user ID when available.
 */
@Injectable()
export class PerformanceInterceptor implements NestInterceptor {
  private readonly logger = new Logger('Performance');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const { method, url } = request;
    const start = process.hrtime.bigint();

    return next.handle().pipe(
      tap(() => {
        const durationNs = process.hrtime.bigint() - start;
        const durationMs = Number(durationNs) / 1_000_000;

        if (durationMs > SLOW_THRESHOLD_MS) {
          const userId =
            (request as Request & { user?: { id: string } }).user?.id ??
            'anonymous';

          this.logger.warn(
            `Slow request: ${method} ${url} took ${durationMs.toFixed(0)}ms [userId: ${userId}]`,
          );
        }
      }),
    );
  }
}
