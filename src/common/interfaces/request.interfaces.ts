import { Request, Response } from 'express';

/**
 * @interface MartaRequest
 * @description Extended Express Request to include custom properties injected by middleware.
 */
export interface MartaRequest extends Request {
  readonly nonce: string;
}

/**
 * @interface MartaResponse
 * @description Extended Express Response to include custom properties in locals.
 */
export interface MartaResponse extends Response {
  locals: {
    nonce: string;
    [key: string]: unknown;
  };
}
