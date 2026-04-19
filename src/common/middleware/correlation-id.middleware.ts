import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID, randomBytes } from 'node:crypto';
import type { NextFunction } from 'express';
import { MartaRequest, MartaResponse } from '../interfaces/request.interfaces';

export const CORRELATION_ID_HEADER = 'x-correlation-id';

@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  use(req: MartaRequest, res: MartaResponse, next: NextFunction): void {
    const correlationId = (req.headers[CORRELATION_ID_HEADER] as string) || randomUUID();
    const nonce = randomBytes(16).toString('base64');

    req.headers[CORRELATION_ID_HEADER] = correlationId;
    res.setHeader(CORRELATION_ID_HEADER, correlationId);

    // `nonce` es opcional en MartaRequest y lo poblamos aquí por diseño (ver
    // request.interfaces.ts). Asignación directa — no necesitamos Object.assign
    // porque el tipo ya no es readonly.
    req.nonce = nonce;
    res.locals.nonce = nonce;

    next();
  }
}
