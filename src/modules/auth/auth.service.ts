import {
  Injectable,
  UnauthorizedException,
  InternalServerErrorException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { generateSecret, generateURI, verifySync } from 'otplib';
import * as QRCode from 'qrcode';
import * as crypto from 'crypto';

// Shim for otplib v13 to maintain compatibility with older 'authenticator' pattern
const authenticator = {
  generateSecret: () => generateSecret(),
  keyuri: (user: string, service: string, secret: string) =>
    generateURI({ label: user, issuer: service, secret }),
  verify: (opts: { token: string; secret: string }) => verifySync(opts).valid,
};

import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { Response } from 'express';
import type { RegisterDto } from './dto/register.dto';
import type { DbProfile } from '../../common/interfaces/database.interfaces';

export interface SignUpResult {
  user: { id: string; email?: string };
  message: string;
}

interface ValidateSessionResult {
  id: string;
  email: string | undefined;
  email_confirmed: boolean;
  profile: DbProfile;
}

interface SignInResult {
  user: { id: string; email?: string };
  session: { access_token: string };
}

interface AuthResult {
  user: { id: string; email?: string; email_confirmed_at?: string };
  session: { access_token: string; expires_at?: number };
  profile: DbProfile;
  requires_2fa?: boolean;
  temp_token?: string;
}

export interface Setup2FAResult {
  secret: string;
  qrCodeUrl: string;
  otpauthUrl: string;
}

export interface Enable2FAResult {
  backupCodes: string[];
  message: string;
}

// In-memory store for temp tokens (short-lived, for 2FA verification during login)
const tempTokenStore = new Map<
  string,
  { userId: string; accessToken: string; expiresAt: number }
>();

// Cleanup expired temp tokens every 5 minutes
setInterval(
  () => {
    const now = Date.now();
    for (const [key, value] of tempTokenStore) {
      if (value.expiresAt < now) tempTokenStore.delete(key);
    }
  },
  5 * 60 * 1000,
);

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /**
   * Registro de 10: Crea usuario en Supabase Auth.
   * El perfil se crea automáticamente vía trigger en la DB usando la metadata.
   */
  async signUp(dto: RegisterDto): Promise<SignUpResult> {
    const client = this.supabaseService.getClient();

    // 1. Crear usuario con metadata para el trigger
    const { data: authData, error: authError } = await client.auth.signUp({
      email: dto.email,
      password: dto.password,
      options: {
        emailRedirectTo: 'https://marta-web-seven.vercel.app/profile',
        data: {
          full_name: dto.fullName,
        },
      },
    });

    if (authError) throw new UnauthorizedException(authError.message);
    if (!authData.user)
      throw new InternalServerErrorException('Error al crear usuario');

    // Send welcome email (fire-and-forget)
    this.notificationsService
      .sendWelcomeRegistration(dto.email, dto.fullName)
      .catch((e) => this.logger.error(`Welcome email error: ${e}`));

    return {
      user: authData.user,
      message: 'Registro completado. Por favor verifica tu email.',
    };
  }

  /**
   * Login Profesional: Valida credenciales y devuelve sesión + perfil.
   * Si el usuario tiene 2FA habilitado, devuelve un token temporal en lugar de la sesión completa.
   */
  async signIn(email: string, password: string): Promise<AuthResult> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.user || !data.session) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const profile = await this.getUserProfile(data.user.id);

    // Check if 2FA is enabled
    if (profile.two_factor_enabled) {
      // Generate a short-lived temp token for 2FA verification
      const tempToken = crypto.randomBytes(32).toString('hex');
      tempTokenStore.set(tempToken, {
        userId: data.user.id,
        accessToken: data.session.access_token,
        expiresAt: Date.now() + 5 * 60 * 1000, // 5 minutes
      });

      return {
        user: { id: data.user.id, email: data.user.email },
        session: { access_token: '' },
        profile: { ...profile, totp_secret: null, backup_codes: null },
        requires_2fa: true,
        temp_token: tempToken,
      };
    }

    return {
      user: {
        id: data.user.id,
        email: data.user.email,
        email_confirmed_at: data.user.email_confirmed_at,
      },
      session: {
        access_token: data.session.access_token,
        expires_at: data.session.expires_at,
      },
      profile: { ...profile, totp_secret: null, backup_codes: null },
    };
  }

  /**
   * Obtiene el perfil del usuario desde la tabla pública.
   * SI NO EXISTE, lo crea en caliente (Self-healing) para evitar bloqueos de login.
   */
  async getUserProfile(userId: string): Promise<DbProfile> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle(); // Usamos maybeSingle para manejar el nulo nosotros

    if (data) return data as DbProfile;

    if (error) {
      this.logger.error(`Error crítico consultando perfil ${userId}: ${error.message}`);
      throw new InternalServerErrorException('Error recuperando perfil');
    }

    // Si llegamos acá, el perfil no existe (usuario viejo o trigger fallido)
    // ¡LO CREAMOS EN CALIENTE!
    this.logger.warn(`Perfil no encontrado para ${userId}. Intentando creación de emergencia...`);
    
    // Intentamos sacar el nombre de la metadata de Auth
    const { data: { user }, error: userError } = await client.auth.admin.getUserById(userId);
    const fullName = user?.user_metadata?.full_name || 'Usuario';

    const { data: newProfile, error: createError } = await client
      .from('profiles')
      .insert({ id: userId, full_name: fullName, role: 'user' })
      .select()
      .single();

    if (createError) {
      this.logger.error(`Fallo catastrófico al autoreparar perfil ${userId}: ${createError.message}`);
      throw new InternalServerErrorException('Error recuperando perfil');
    }

    return newProfile as DbProfile;
  }

  /**
   * Setea la cookie HttpOnly para persistencia absoluta (8 horas de sesión).
   */
  setSessionCookie(res: Response, token: string): void {
    res.cookie('marta_session', token, {
      httpOnly: true,
      secure: true, // Siempre secure en producción/Vercel
      sameSite: 'none', // Necesario para cross-site cookies si Front/Back están en dominios distintos
      maxAge: 8 * 3600 * 1000, // 8 horas de sesión
      path: '/',
    });
  }

  clearSessionCookie(res: Response): void {
    res.clearCookie('marta_session', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
    });
  }

  async validateSession(token: string): Promise<ValidateSessionResult> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) throw new UnauthorizedException('Sesión expirada');

    const profile = await this.getUserProfile(data.user.id);
    return {
      id: data.user.id,
      email: data.user.email,
      email_confirmed: !!data.user.email_confirmed_at, // Booleano para el Front
      profile: { ...profile, totp_secret: null, backup_codes: null },
    };
  }

  async register(dto: RegisterDto): Promise<SignUpResult> {
    return this.signUp(dto);
  }

  async forgotPassword(email: string): Promise<{ message: string }> {
    const client = this.supabaseService.getClient();
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: 'https://marta-web-seven.vercel.app/reset-password',
    });
    // Always return success to prevent email enumeration
    if (error) this.logger.warn(`Forgot password error: ${error.message}`);
    return {
      message:
        'Si el email existe, recibirás un enlace para restablecer tu contraseña.',
    };
  }

  async resetPassword(
    token: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    const client = this.supabaseService.getClient();
    // Verify the recovery token and set new password
    const { error: verifyError } = await client.auth.verifyOtp({
      token_hash: token,
      type: 'recovery',
    });
    if (verifyError)
      throw new UnauthorizedException('Token inválido o expirado');

    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error)
      throw new InternalServerErrorException(
        'Error al actualizar la contraseña',
      );
    return { message: 'Contraseña actualizada exitosamente.' };
  }

  async resendVerification(email: string): Promise<{ message: string }> {
    const client = this.supabaseService.getClient();
    const { error } = await client.auth.resend({
      type: 'signup',
      email,
      options: {
        emailRedirectTo: 'https://marta-web-seven.vercel.app/profile',
      },
    });
    if (error) this.logger.warn(`Resend verification error: ${error.message}`);
    return {
      message: 'Si el email existe, se reenviará el correo de verificación.',
    };
  }

  async refreshSession(
    currentToken: string,
  ): Promise<{ access_token: string }> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client.auth.refreshSession();
    if (error || !data.session) {
      // Try with the token directly
      const { data: userData } = await client.auth.getUser(currentToken);
      if (!userData.user)
        throw new UnauthorizedException(
          'Sesión expirada, inicia sesión de nuevo',
        );
      throw new UnauthorizedException('No se pudo refrescar la sesión');
    }
    return { access_token: data.session.access_token };
  }

  // ─── 2FA Methods ─────────────────────────────────────────────────────

  /**
   * Genera un secreto TOTP y QR code para configurar 2FA.
   * El secreto NO se persiste hasta que el usuario lo verifica.
   */
  async generate2FASecret(userId: string): Promise<Setup2FAResult> {
    const client = this.supabaseService.getClient();
    const { data: user } = await client.auth.admin.getUserById(userId);
    const email = user?.user?.email || 'user';

    const secret = authenticator.generateSecret();
    const otpauthUrl = authenticator.keyuri(email, 'Marta', secret);
    const qrCodeUrl = await QRCode.toDataURL(otpauthUrl);

    return { secret, qrCodeUrl, otpauthUrl };
  }

  /**
   * Verifica el código TOTP y habilita 2FA.
   * Persiste el secreto y genera códigos de respaldo.
   */
  async enable2FA(
    userId: string,
    token: string,
    secret: string,
  ): Promise<Enable2FAResult> {
    // Verify the token against the provided secret
    const isValid = authenticator.verify({ token, secret });
    if (!isValid) {
      throw new BadRequestException('Código TOTP inválido. Intentá de nuevo.');
    }

    // Generate 8 backup codes
    const backupCodes = Array.from({ length: 8 }, () =>
      crypto.randomBytes(4).toString('hex'),
    );

    // Hash backup codes before storing
    const hashedCodes = backupCodes.map((code) =>
      crypto.createHash('sha256').update(code).digest('hex'),
    );

    // Persist to database
    const client = this.supabaseService.getClient();
    const { error } = await client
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

    return {
      backupCodes,
      message: '2FA habilitado exitosamente. Guardá los códigos de respaldo.',
    };
  }

  /**
   * Verifica el código TOTP durante el login (segundo paso).
   * Acepta tanto códigos TOTP como códigos de respaldo.
   */
  async verify2FA(tempToken: string, token: string): Promise<AuthResult> {
    // Validate temp token
    const stored = tempTokenStore.get(tempToken);
    if (!stored || stored.expiresAt < Date.now()) {
      tempTokenStore.delete(tempToken);
      throw new UnauthorizedException(
        'Token temporal expirado. Iniciá sesión de nuevo.',
      );
    }

    const { userId, accessToken } = stored;
    const profile = await this.getUserProfile(userId);

    if (!profile.totp_secret) {
      throw new BadRequestException(
        '2FA no está configurado para este usuario',
      );
    }

    // Try TOTP verification first
    let isValid = authenticator.verify({
      token,
      secret: profile.totp_secret,
    });

    // If TOTP fails, try backup codes
    if (!isValid && profile.backup_codes?.length) {
      const hashedInput = crypto
        .createHash('sha256')
        .update(token)
        .digest('hex');
      const codeIndex = profile.backup_codes.indexOf(hashedInput);

      if (codeIndex !== -1) {
        isValid = true;
        // Remove used backup code
        const updatedCodes = [...profile.backup_codes];
        updatedCodes.splice(codeIndex, 1);

        const client = this.supabaseService.getClient();
        await client
          .from('profiles')
          .update({ backup_codes: updatedCodes })
          .eq('id', userId);
      }
    }

    if (!isValid) {
      throw new UnauthorizedException('Código 2FA inválido');
    }

    // Clean up temp token
    tempTokenStore.delete(tempToken);

    // Get user data from Supabase
    const client = this.supabaseService.getClient();
    const { data: userData } = await client.auth.getUser(accessToken);

    return {
      user: {
        id: userId,
        email: userData?.user?.email,
        email_confirmed_at: userData?.user?.email_confirmed_at,
      },
      session: { access_token: accessToken },
      profile: { ...profile, totp_secret: null, backup_codes: null },
    };
  }

  /**
   * Deshabilita 2FA (requiere código TOTP válido para confirmar).
   */
  async disable2FA(
    userId: string,
    token: string,
  ): Promise<{ message: string }> {
    const profile = await this.getUserProfile(userId);

    if (!profile.two_factor_enabled || !profile.totp_secret) {
      throw new BadRequestException('2FA no está habilitado');
    }

    const isValid = authenticator.verify({
      token,
      secret: profile.totp_secret,
    });

    if (!isValid) {
      throw new UnauthorizedException('Código TOTP inválido');
    }

    const client = this.supabaseService.getClient();
    const { error } = await client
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
}
