import { ExceptionFilter, Catch, HttpException, HttpStatus } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import type { Request, Response } from 'express';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

interface HttpExceptionResponse {
  message?: string | string[];
  statusCode?: number;
  error?: string;
}

/**
 * @filter AllExceptionsFilter
 * @description Asegura que el servidor NUNCA se caiga y devuelva errores legibles en español.
 * NUNCA expone stack traces ni detalles internos en producción.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    @InjectPinoLogger(AllExceptionsFilter.name)
    private readonly logger: PinoLogger,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    const rawResponse =
      exception instanceof HttpException ? exception.getResponse() : 'Internal Server Error';

    // 5xx → ERROR (real failures that need attention)
    // 4xx → DEBUG (expected client errors — 401 on /auth/session is normal for anonymous users)
    if (status >= 500) {
      this.logger.error(
        {
          method: request.method,
          url: request.url,
          status,
          response: rawResponse,
          stack: exception instanceof Error ? exception.stack : String(exception),
        },
        `[${request.method}] ${request.url} ${status}`,
      );
    } else {
      this.logger.debug(`[${request.method}] ${request.url} ${status}`);
    }

    const errorMessage = this.getHumanMessage(exception, rawResponse, status);

    response.status(status).json({
      success: false,
      error: {
        message: errorMessage,
        code: this.getErrorCode(status),
      },
      timestamp: new Date().toISOString(),
    });
  }

  private getHumanMessage(exception: unknown, defaultMessage: unknown, status: number): string {
    // Handle ValidationPipe array messages (class-validator)
    if (typeof defaultMessage === 'object' && defaultMessage !== null) {
      const resp = defaultMessage as HttpExceptionResponse;
      if (Array.isArray(resp.message) && resp.message.length > 0) {
        return resp.message[0];
      }
      if (typeof resp.message === 'string' && resp.message) {
        return resp.message;
      }
    }

    const msg =
      typeof defaultMessage === 'string' ? defaultMessage : this.getStatusFallback(status);

    if (exception && typeof exception === 'object' && 'message' in exception) {
      const err = exception as { message: string };
      // Postgres / Supabase specific errors — intercept raw DB messages
      if (err.message.includes('violates foreign key constraint')) {
        if (err.message.includes('fk_products_category')) {
          if (err.message.includes('update or delete on table'))
            return 'No se puede eliminar esta categoría porque tiene productos asociados. Reasigna o elimina los productos primero.';
          return 'La categoría especificada no existe.';
        }
        if (err.message.includes('product_id')) return 'El producto referenciado no existe.';
        return 'Error de integridad: un recurso relacionado no fue encontrado.';
      }

      if (err.message.includes('duplicate key value violates unique constraint')) {
        if (err.message.includes('slug'))
          return 'Ya existe un producto con un nombre similar. Usa un nombre diferente.';
        if (err.message.includes('email')) return 'Este correo electrónico ya está registrado.';
        if (err.message.includes('code')) return 'Ya existe un cupón con ese código.';
        return 'Ya existe un registro con estos datos.';
      }

      if (err.message.includes('violates not-null constraint')) {
        return 'Faltan campos obligatorios para completar la operación.';
      }

      if (err.message.includes('read-only transaction')) {
        return 'El sistema está en modo lectura temporalmente. Inténtalo de nuevo en unos minutos.';
      }

      if (err.message.includes('check constraint')) {
        return 'Los datos no cumplen las validaciones requeridas. Revisa el formulario.';
      }

      if (
        err.message.includes('value too long') ||
        err.message.includes('string_data_right_truncation')
      ) {
        return 'Uno de los campos excede el largo máximo permitido.';
      }

      // Never leak raw Postgres/Supabase error messages to the client
      if (
        err.message.includes('PGRST') ||
        err.message.includes('PostgrestError') ||
        err.message.includes('relation ') ||
        err.message.includes('column ')
      ) {
        this.logger.error(`Suppressed raw DB error: ${err.message}`);
        return 'Ocurrió un error inesperado. Inténtalo de nuevo o contáctanos por WhatsApp.';
      }
    }

    // For 500 errors, never return raw technical messages
    if (status === HttpStatus.INTERNAL_SERVER_ERROR && this.looksInternal(msg)) {
      return 'Ocurrió un error inesperado. Inténtalo de nuevo o contáctanos por WhatsApp.';
    }

    return msg;
  }

  /** Detect messages that look like internal/technical errors */
  private looksInternal(msg: string): boolean {
    const patterns = [
      'error.message',
      'TypeError',
      'Cannot read',
      'undefined',
      'ECONNREFUSED',
      'ETIMEDOUT',
      'Internal Server Error',
      'fetch failed',
    ];
    return patterns.some((p) => msg.includes(p));
  }

  /** User-friendly fallback messages by HTTP status */
  private getStatusFallback(status: number): string {
    const fallbacks: Record<number, string> = {
      400: 'Los datos enviados no son válidos. Revisa el formulario e inténtalo de nuevo.',
      401: 'Tu sesión expiró. Inicia sesión de nuevo.',
      403: 'No tienes permiso para realizar esta acción.',
      404: 'El recurso solicitado no fue encontrado.',
      409: 'Ya existe un registro con estos datos.',
      413: 'El archivo es demasiado grande. Máximo 5MB.',
      422: 'Los datos enviados no son válidos. Revisa el formulario e inténtalo de nuevo.',
      429: 'Demasiados intentos. Espera unos minutos antes de volver a intentarlo.',
      500: 'Ocurrió un error inesperado. Inténtalo de nuevo o contáctanos por WhatsApp.',
    };
    return (
      fallbacks[status] ||
      'Ocurrió un error inesperado. Inténtalo de nuevo o contáctanos por WhatsApp.'
    );
  }

  private getErrorCode(status: number): string {
    const codes: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      413: 'PAYLOAD_TOO_LARGE',
      422: 'VALIDATION_ERROR',
      429: 'TOO_MANY_REQUESTS',
      500: 'INTERNAL_ERROR',
    };
    return codes[status] || 'UNKNOWN_ERROR';
  }
}
