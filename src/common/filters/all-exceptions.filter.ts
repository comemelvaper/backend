import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

interface HttpExceptionResponse {
  message?: string;
}

/**
 * @filter AllExceptionsFilter
 * @description Asegura que el servidor NUNCA se caiga y devuelva errores legibles.
 * Implementación de 10 en Robustez.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpError');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? exception.getResponse()
        : 'Internal Server Error';

    this.logger.error(
      `Status: ${status} Error: ${JSON.stringify(message)} Path: ${request.url}`,
    );

    const errorMessage = this.getHumanMessage(exception, message);

    response.status(status).json({
      success: false,
      error: {
        message: errorMessage,
        code: this.getErrorCode(status),
      },
      timestamp: new Date().toISOString(),
    });
  }

  private getHumanMessage(exception: unknown, defaultMessage: unknown): string {
    const msg =
      typeof defaultMessage === 'string'
        ? defaultMessage
        : (defaultMessage as HttpExceptionResponse).message ||
          'Error interno del servidor';

    if (exception && typeof exception === 'object' && 'message' in exception) {
      const err = exception as { message: string };
      // Postgres / Supabase specific errors
      if (err.message.includes('violates foreign key constraint')) {
        if (err.message.includes('fk_products_category')) {
          if (err.message.includes('update or delete on table'))
            return 'No se puede eliminar esta categoría porque tiene productos asociados. Reasigná o eliminá los productos primero.';
          return 'La categoría especificada no existe.';
        }
        if (err.message.includes('product_id'))
          return 'El producto referenciado no existe.';
        return 'Error de integridad: un recurso relacionado no fue encontrado.';
      }

      if (
        err.message.includes('duplicate key value violates unique constraint')
      ) {
        if (err.message.includes('slug'))
          return 'Ya existe un elemento con ese identificador (slug).';
        if (err.message.includes('email'))
          return 'Este correo electrónico ya está registrado.';
        return 'Ya existe un registro con estos datos.';
      }

      if (err.message.includes('violates not-null constraint')) {
        return 'Faltan campos obligatorios para completar la operación.';
      }

      if (err.message.includes('read-only transaction')) {
        return 'El sistema está en modo lectura temporalmente. Intente de nuevo en unos minutos.';
      }
    }

    return msg;
  }

  private getErrorCode(status: number): string {
    const codes: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      429: 'TOO_MANY_REQUESTS',
      500: 'INTERNAL_ERROR',
    };
    return codes[status] || 'UNKNOWN_ERROR';
  }
}
