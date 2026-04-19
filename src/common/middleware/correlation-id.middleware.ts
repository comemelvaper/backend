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

    // Explicitly casting for internal injection without 'any'
    Object.assign(req, { nonce });
    res.locals.nonce = nonce;

    next();
  }
}
