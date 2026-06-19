import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

interface AuthenticatedRequest {
  method: string;
  url: string;
  user?: { id?: string };
}

/**
 * @interceptor AuditInterceptor
 * @description Registra en log cada mutación (POST, PUT, PATCH, DELETE) en
 * endpoints de admin. Identifica al usuario actuante y la acción realizada.
 * No loguea GET ni info sensible (body, headers, IP).
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    @InjectPinoLogger('Audit')
    private readonly logger: PinoLogger,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const { method, url, user } = req;

    // Solo auditar escrituras — GET no genera trail
    const writeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
    if (!writeMethods.has(method)) {
      return next.handle();
    }

    const userId = user?.id ?? 'anonymous';
    const timestamp = new Date().toISOString();

    return next.handle().pipe(
      tap(() => {
        this.logger.info(`${timestamp} | ${userId} | ${method} ${url}`);
      }),
    );
  }
}
