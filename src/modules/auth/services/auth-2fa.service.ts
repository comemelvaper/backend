import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import * as crypto from 'crypto';
import { generateSecret, generateURI, verifySync } from 'otplib';
import * as QRCode from 'qrcode';
import { SessionStoreService } from '../../../common/session-store/session-store.service';
import { SupabaseService } from '../../../common/supabase/supabase.service';
import type { DbProfile } from '../../../common/interfaces/database.interfaces';

// Shim for otplib v13 to maintain compatibility with older 'authenticator' pattern
const authenticator = {
  generateSecret: (): string => generateSecret(),
  keyuri: (user: string, service: string, secret: string): string =>
    generateURI({ label: user, issuer: service, secret }),
  verify: (opts: { token: string; secret: string }): boolean => verifySync(opts).valid,
};

export interface Setup2FAResult {
  secret: string;
  qrCodeUrl: string;
  otpauthUrl: string;
}

export interface Enable2FAResult {
  backupCodes: string[];
  message: string;
}

interface Verify2FASuccess {
  userId: string;
  accessToken: string;
  profile: DbProfile;
}

/**
 * Two-Factor Authentication service.
 * - Generates TOTP secrets + QR codes for setup
 * - Enables 2FA with secret persistence + session invalidation
 * - Verifies TOTP codes (with backup code fallback) during login
 * - Disables 2FA (requires valid TOTP confirmation)
 */
@Injectable()
export class Auth2FAService {
  constructor(
    @InjectPinoLogger(Auth2FAService.name)
    private readonly logger: PinoLogger,
    private readonly supabaseService: SupabaseService,
    private readonly sessionStore: SessionStoreService,
  ) {}

  /**
   * Generates a TOTP secret + QR code for user setup.
   * The secret is NOT persisted until the user verifies via enable2FA().
   */
  async generateSecret(userId: string): Promise<Setup2FAResult> {
    const adminClient = this.supabaseService.getAdminClient();
    const { data: user } = await adminClient.auth.admin.getUserById(userId);
    const email = user?.user?.email || 'user';

    const secret = authenticator.generateSecret();
    const otpauthUrl = authenticator.keyuri(email, 'Marta', secret);
    const qrCodeUrl = await QRCode.toDataURL(otpauthUrl);

    return { secret, qrCodeUrl, otpauthUrl };
  }

  /**
   * Verifies the user-provided TOTP token against the given secret,
   * then persists the secret + backup codes and invalidates previous sessions.
   * CRITICAL: If session invalidation fails, 2FA activation is rolled back
   * to prevent account takeover via pre-2FA session tokens.
   */
  async enable(userId: string, token: string, secret: string): Promise<Enable2FAResult> {
    const isValid = authenticator.verify({ token, secret });
    if (!isValid) {
      throw new BadRequestException('Código TOTP inválido. Intentá de nuevo.');
    }

    const backupCodes = Array.from({ length: 8 }, () => crypto.randomBytes(4).toString('hex'));
    const hashedCodes = backupCodes.map((code) =>
      crypto.createHash('sha256').update(code).digest('hex'),
    );

    const adminClient = this.supabaseService.getAdminClient();
    const { error } = await adminClient
      .from('profiles')
      .update({
        totp_secret: secret,
        two_factor_enabled: true,
        backup_codes: hashedCodes,
      })
      .eq('id', userId);

    if (error) {
      this.logger.error(`Error enabling 2FA for ${userId}: ${error.message}`);
      throw new InternalServerErrorException('Error al habilitar 2FA');
    }

    // Invalidate all existing sessions so old cookies cannot bypass 2FA.
    const { error: sessionError } = await adminClient.auth.admin.updateUserById(userId, {});
    if (sessionError) {
      this.logger.error(
        `enable2FA: failed to invalidate previous sessions for ${userId}: ${sessionError.message}. Rolling back 2FA activation.`,
      );
      await adminClient
        .from('profiles')
        .update({
          totp_secret: null,
          two_factor_enabled: false,
          backup_codes: null,
        })
        .eq('id', userId);
      throw new InternalServerErrorException(
        'No se pudieron invalidar las sesiones previas. La activación de 2FA fue cancelada por seguridad. Intentá de nuevo.',
      );
    }

    this.logger.info(`enable2FA: previous sessions invalidated for user ${userId}`);

    return {
      backupCodes,
      message: '2FA habilitado exitosamente. Guardá los códigos de respaldo.',
    };
  }

  /**
   * Verifies TOTP (or backup code) during login second step.
   * On success, consumes the temp token and returns the data needed for session creation.
   * @param getProfile — injected profile lookup (provided by AuthService to avoid circular dep)
   */
  async verify(
    tempToken: string,
    token: string,
    getProfile: (userId: string) => Promise<DbProfile>,
  ): Promise<Verify2FASuccess> {
    const key = `temp_token:${tempToken}`;
    const stored = await this.sessionStore.get<{
      userId: string;
      accessToken: string;
    }>(key);

    if (!stored) {
      throw new UnauthorizedException('La sesión de verificación expiró. Iniciá sesión de nuevo');
    }

    const { userId, accessToken } = stored;
    const profile = await getProfile(userId);

    if (!profile.totp_secret) {
      throw new BadRequestException('2FA no está configurado para este usuario');
    }

    let isValid = authenticator.verify({
      token,
      secret: profile.totp_secret,
    });

    // Backup code fallback
    if (!isValid && profile.backup_codes?.length) {
      const hashedInput = crypto.createHash('sha256').update(token).digest('hex');
      const codeIndex = profile.backup_codes.indexOf(hashedInput);

      if (codeIndex !== -1) {
        isValid = true;
        const updatedCodes = [...profile.backup_codes];
        updatedCodes.splice(codeIndex, 1);

        const adminClient = this.supabaseService.getAdminClient();
        await adminClient.from('profiles').update({ backup_codes: updatedCodes }).eq('id', userId);
      }
    }

    if (!isValid) {
      throw new UnauthorizedException('Código de verificación incorrecto');
    }

    await this.sessionStore.delete(key);

    return { userId, accessToken, profile };
  }

  /**
   * Disables 2FA for the user. Requires valid TOTP confirmation.
   */
  async disable(userId: string, token: string, profile: DbProfile): Promise<{ message: string }> {
    if (!profile.two_factor_enabled || !profile.totp_secret) {
      throw new BadRequestException('2FA no está habilitado');
    }

    const isValid = authenticator.verify({
      token,
      secret: profile.totp_secret,
    });

    if (!isValid) {
      throw new UnauthorizedException(
        'Código de verificación incorrecto. Revisá tu app de autenticación.',
      );
    }

    const adminClient = this.supabaseService.getAdminClient();
    const { error } = await adminClient
      .from('profiles')
      .update({
        totp_secret: null,
        two_factor_enabled: false,
        backup_codes: null,
      })
      .eq('id', userId);

    if (error) {
      this.logger.error(`Error disabling 2FA for ${userId}: ${error.message}`);
      throw new InternalServerErrorException('Error al deshabilitar 2FA');
    }

    return { message: '2FA deshabilitado exitosamente.' };
  }

  /**
   * Creates a temporary token for 2FA-required login flows.
   * Stores {userId, accessToken} in the session store with 5min TTL.
   */
  async createTempToken(userId: string, accessToken: string): Promise<string> {
    const tempToken = crypto.randomBytes(32).toString('hex');
    await this.sessionStore.set(
      `temp_token:${tempToken}`,
      { userId, accessToken },
      5 * 60, // 300 seconds
    );
    return tempToken;
  }
}
