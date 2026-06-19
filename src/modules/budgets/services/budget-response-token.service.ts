import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import * as crypto from 'crypto';
import { SupabaseService } from '../../../common/supabase/supabase.service';
import { DbDesignProposal } from '../../../common/interfaces/database.interfaces';

export type TokenInvalidReason = 'expired' | 'used' | 'invalid';

export interface ValidateTokenResult {
  budgetId: string | null;
  valid: boolean;
  reason?: TokenInvalidReason;
}

/** Budget status tras consumir el token (cliente only). */
export type TokenConsumeStatus = 'accepted' | 'rejected';

/**
 * Servicio de tokens de respuesta del cliente (accept/reject).
 *
 * A diferencia de `BudgetsTokenService` (HMAC in-memory, legacy), este servicio
 * persiste el token en `design_proposals.accept_token` y permite:
 *   - consumirlo atómicamente en una sola UPDATE (`validateAndConsumeToken`)
 *   - expirarlo por tiempo (`accept_token_expires_at`)
 *   - marcarlo como usado sin borrarlo (`accept_token_used_at`)
 *   - el cliente responde sin guard, solo con el token
 *
 * Atomicidad (W3): el consumo usa UPDATE ... WHERE clause match
 * (accept_token = $1 AND accept_token_used_at IS NULL AND
 *  accept_token_expires_at > now()) — si dos requests corren a la vez solo
 * una ve filas afectadas; la otra falla con BadRequest.
 */
@Injectable()
export class BudgetResponseTokenService {
  private readonly defaultExpiryDays: number;

  constructor(
    @InjectPinoLogger(BudgetResponseTokenService.name)
    private readonly logger: PinoLogger,
    private readonly supabaseService: SupabaseService,
    private readonly configService: ConfigService,
  ) {
    const raw = this.configService.get<string>('BUDGET_ACCEPT_TOKEN_EXPIRES_DAYS');
    const parsed = raw ? parseInt(raw, 10) : NaN;
    this.defaultExpiryDays = Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
  }

  /**
   * Genera un token criptográficamente seguro, lo persiste en DB y devuelve
   * el token + su fecha de expiración. Si ya existía un token, lo rota y
   * limpia el `used_at` para que el nuevo token sea consumible.
   */
  async generateToken(budgetId: string): Promise<{ token: string; expiresAt: Date }> {
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + this.defaultExpiryDays * 24 * 60 * 60 * 1000);

    const client = this.supabaseService.getAdminClient();
    const { error } = await client
      .from('design_proposals')
      .update({
        accept_token: token,
        accept_token_expires_at: expiresAt.toISOString(),
        accept_token_used_at: null,
      })
      .eq('id', budgetId);

    if (error) {
      this.logger.error(`Error generating accept token for ${budgetId}: ${error.message}`);
      throw new InternalServerErrorException('No se pudo generar el token de respuesta.');
    }

    return { token, expiresAt };
  }

  /**
   * Valida el token contra DB. Devuelve el budgetId si es válido (vigente y
   * no consumido todavía). Pensado para previsualizar el presupuesto antes
   * de que el cliente pulse accept/reject — NO consume el token.
   */
  async validateToken(token: string): Promise<ValidateTokenResult> {
    if (!token || typeof token !== 'string' || token.length < 32) {
      return { budgetId: null, valid: false, reason: 'invalid' };
    }

    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('design_proposals')
      .select('id, accept_token_expires_at, accept_token_used_at')
      .eq('accept_token', token)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error validating accept token: ${error.message}`);
      return { budgetId: null, valid: false, reason: 'invalid' };
    }

    if (!data) {
      // Token nunca existió o fue rotado.
      return { budgetId: null, valid: false, reason: 'invalid' };
    }

    if (data.accept_token_used_at) {
      return { budgetId: data.id, valid: false, reason: 'used' };
    }

    if (data.accept_token_expires_at) {
      const expiresAt = new Date(data.accept_token_expires_at).getTime();
      if (Number.isNaN(expiresAt) || expiresAt < Date.now()) {
        return { budgetId: data.id, valid: false, reason: 'expired' };
      }
    }

    return { budgetId: data.id, valid: true };
  }

  /**
   * Consumo atómico del token (W3).
   *
   * Ejecuta UNA sola UPDATE que hace match por `accept_token`, exige que el
   * token NO haya sido consumido todavía (`accept_token_used_at IS NULL`) y
   * que siga dentro de expiración. Si todas las condiciones se cumplen, la
   * misma query:
   *   - actualiza `status` al nuevo estado (accepted | rejected)
   *   - marca `accept_token_used_at = now()`
   *   - devuelve la fila completa (.select().single())
   *
   * Si el token está expirado, ya fue consumido, o no existe → el WHERE no
   * matchea, `single()` retorna error PGRST116 ("0 rows") y lanzamos 400.
   *
   * Es IMPOSIBLE consumir el mismo token dos veces porque la segunda
   * concurrent UPDATE no encuentra fila (la primera ya seteó `used_at`).
   */
  async validateAndConsumeToken(
    token: string,
    newStatus: TokenConsumeStatus,
  ): Promise<DbDesignProposal> {
    if (!token || typeof token !== 'string' || token.length < 32) {
      throw new BadRequestException('El enlace de respuesta es inválido.');
    }

    const client = this.supabaseService.getAdminClient();
    const nowIso = new Date().toISOString();

    const { data, error } = await client
      .from('design_proposals')
      .update({
        status: newStatus,
        accept_token_used_at: nowIso,
      })
      .eq('accept_token', token)
      .is('accept_token_used_at', null)
      .gt('accept_token_expires_at', nowIso)
      .select(
        'id, user_id, title, description, status, design_file_url, budget_url, admin_pdf_url, client_pdf_url, final_price, admin_notes, proposed_details, phone, guest_email, guest_name, images_urls, type, created_at, updated_at, accept_token, accept_token_expires_at, accept_token_used_at, legacy_admin_override',
      )
      .maybeSingle();

    if (error) {
      this.logger.error(`Error consuming accept token: ${error.message}`);
      throw new InternalServerErrorException('No se pudo procesar la respuesta.');
    }

    if (!data) {
      // El WHERE no casó: token inválido, expirado, o ya consumido por otra
      // request concurrente. Mensaje único para no filtrar cuál fue.
      throw new BadRequestException(
        'El enlace de respuesta es inválido, ha expirado o ya fue utilizado.',
      );
    }

    return data as unknown as DbDesignProposal;
  }

  /**
   * @deprecated desde 2026-04-19 — el consumo atómico vía
   * `validateAndConsumeToken()` marca `accept_token_used_at` en la misma
   * UPDATE que cambia el status, haciendo innecesario un segundo paso.
   * Se mantiene para compatibilidad con callers legacy; no se invoca desde
   * `respondWithToken` en el flujo nuevo.
   */
  async invalidateToken(budgetId: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    const { error } = await client
      .from('design_proposals')
      .update({
        accept_token_used_at: new Date().toISOString(),
      })
      .eq('id', budgetId);

    if (error) {
      this.logger.error(`Error invalidating accept token for ${budgetId}: ${error.message}`);
    }
  }
}
