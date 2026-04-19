import { Request, Response } from 'express';

/**
 * @interface MartaRequest
 * @description Extended Express Request with custom properties injected by middleware.
 *
 * Nota (I1): `nonce` NO es `readonly` porque es seteado por
 * `CorrelationIdMiddleware` en tiempo de ejecución vía `Object.assign(req, { nonce })`.
 * Declararlo `readonly` era un falso contrato: el middleware necesitaba mutar el
 * objeto y el tipo fingía inmutabilidad. Se mantiene opcional porque en teoría
 * se accede SIEMPRE después de que el middleware corrió; los consumidores deben
 * asumirlo presente en rutas gestionadas por Nest. Fuera del pipeline (tests,
 * handlers no enrutados) puede faltar — de ahí el `?`.
 */
export interface MartaRequest extends Request {
  nonce?: string;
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
