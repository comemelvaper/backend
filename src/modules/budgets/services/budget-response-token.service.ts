import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { SupabaseService } from '../../../common/supabase/supabase.service';

export type TokenInvalidReason = 'expired' | 'used' | 'invalid';

export interface ValidateTokenResult {
  budgetId: string | null;
  valid: boolean;
  reason?: TokenInvalidReason;
}

/**
 * Servicio de tokens de respuesta del cliente (accept/reject).
 *
 * A diferencia de `BudgetsTokenService` (HMAC in-memory, legacy), este servicio
 * persiste el token en `design_proposals.accept_token` y permite:
 *   - invalidarlo tras uso (set NULL) para evitar replay
 *   - expirarlo por tiempo (`accept_token_expires_at`)
 *   - el cliente responde sin guard, solo con el token
 */
@Injectable()
export class BudgetResponseTokenService {
  private readonly logger = new Logger(BudgetResponseTokenService.name);
  private readonly defaultExpiryDays: number;

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly configService: ConfigService,
  ) {
    const raw = this.configService.get<string>('BUDGET_ACCEPT_TOKEN_EXPIRES_DAYS');
    const parsed = raw ? parseInt(raw, 10) : NaN;
    this.defaultExpiryDays = Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
  }

  /**
   * Genera un token criptográficamente seguro, lo persiste en DB y devuelve
   * el token + su fecha de expiración. Si ya existía un token, lo rota.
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
      })
      .eq('id', budgetId);

    if (error) {
      this.logger.error(`Error generating accept token for ${budgetId}: ${error.message}`);
      throw new InternalServerErrorException('No se pudo generar el token de respuesta.');
    }

    return { token, expiresAt };
  }

  /**
   * Valida el token contra DB. Devuelve el budgetId si es válido.
   * Las razones posibles de invalidez son: `expired`, `used`, `invalid`.
   */
  async validateToken(token: string): Promise<ValidateTokenResult> {
    if (!token || typeof token !== 'string' || token.length < 32) {
      return { budgetId: null, valid: false, reason: 'invalid' };
    }

    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('design_proposals')
      .select('id, accept_token_expires_at')
      .eq('accept_token', token)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error validating accept token: ${error.message}`);
      return { budgetId: null, valid: false, reason: 'invalid' };
    }

    if (!data) {
      // Token no encontrado: puede haber sido usado (set NULL) o nunca existió.
      return { budgetId: null, valid: false, reason: 'used' };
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
   * Invalida el token actual (set NULL) tras uso por el cliente.
   */
  async invalidateToken(budgetId: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    const { error } = await client
      .from('design_proposals')
      .update({
        accept_token: null,
        accept_token_expires_at: null,
      })
      .eq('id', budgetId);

    if (error) {
      this.logger.error(`Error invalidating accept token for ${budgetId}: ${error.message}`);
    }
  }
}
