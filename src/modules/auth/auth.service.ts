import {
  Injectable,
  UnauthorizedException,
  InternalServerErrorException,
  BadRequestException,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SessionStoreService } from '../../common/session-store/session-store.service';
import { AuthRateLimitService } from './services/auth-rate-limit.service';
import { Auth2FAService } from './services/auth-2fa.service';
import type {
  Setup2FAResult as TwoFASetupResult,
  Enable2FAResult as TwoFAEnableResult,
} from './services/auth-2fa.service';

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

interface AuthResult {
  user: { id: string; email?: string; email_confirmed_at?: string };
  session: { access_token: string; expires_at?: number };
  profile: DbProfile;
  requires_2fa?: boolean;
  temp_token?: string;
}

// Re-exported for backward compatibility with callers using AuthService types.
export type Setup2FAResult = TwoFASetupResult;
export type Enable2FAResult = TwoFAEnableResult;

@Injectable()
export class AuthService {
  constructor(
    @InjectPinoLogger(AuthService.name)
    private readonly logger: PinoLogger,
    private readonly supabaseService: SupabaseService,
    private readonly notificationsService: NotificationsService,
    private readonly sessionStore: SessionStoreService,
    private readonly rateLimit: AuthRateLimitService,
    private readonly twoFactor: Auth2FAService,
  ) {}

  /**
   * Registro Profesional 10/10:
   * 1. Crea el usuario manualmente vía Admin API (sin enviar email de Supabase).
   * 2. Genera un link de confirmación oficial.
   * 3. Envía un email personalizado desde el Backend con ese link.
   */
  async signUp(dto: RegisterDto): Promise<SignUpResult> {
    const adminClient = this.supabaseService.getAdminClient();

    this.logger.info(`[AUTH] Register attempt: ${dto.email}`);

    // 1. Crear el usuario manualmente
    const { data: userData, error: createError } = await adminClient.auth.admin.createUser({
      email: dto.email,
      password: dto.password,
      email_confirm: false,
      user_metadata: {
        full_name: dto.fullName,
        phone: dto.phone,
      },
      phone: dto.phone,
    });

    if (createError) {
      this.logger.error(`[AUTH] Register failure: ${createError.message}`);
      // Mensaje genérico para prevenir enumeración de emails (email enumeration attack).
      // No se debe revelar si el email ya existe o no — siempre respuesta idéntica.
      throw new BadRequestException(
        'No se pudo completar el registro. Verificá los datos ingresados.',
      );
    }

    if (!userData.user) {
      throw new InternalServerErrorException('No se pudo crear el usuario');
    }

    if (dto.design_preferences) {
      const { error: profileError } = await adminClient
        .from('profiles')
        .update({ design_preferences: dto.design_preferences })
        .eq('id', userData.user.id);

      if (profileError) {
        this.logger.warn(
          `Failed to save initial design preferences for ${userData.user.id}: ${profileError.message}`,
        );
      }
    }

    // 2. Generar el link de confirmación oficial
    const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
      type: 'signup',
      email: dto.email,
      password: dto.password, // Requerido para el tipo 'signup'
      options: {
        redirectTo: process.env['FRONTEND_URL'] ?? 'https://martasubliarte.com',
      },
    });

    if (linkError || !linkData.properties?.action_link) {
      this.logger.error(`[AUTH] Verification link generation failure: ${linkError?.message}`);
      // Si el link falla, al menos el usuario ya existe, pero el flujo se rompe
      throw new InternalServerErrorException('Error al generar el enlace de verificación');
    }

    // 3. Enviar el email personalizado
    await this.notificationsService
      .sendVerificationEmail(dto.email, dto.fullName, linkData.properties.action_link)
      .catch((e) => this.logger.error(`Error al encolar email de verificación: ${e}`));

    this.logger.info(`[AUTH] Register success: ${dto.email}`);

    return {
      user: userData.user,
      message: 'Cuenta creada. Por favor revisa tu email para confirmar tu cuenta.',
    };
  }

  /**
   * Login Profesional: Valida credenciales y devuelve sesión + perfil.
   * Si el usuario tiene 2FA habilitado, devuelve un token temporal en lugar de la sesión completa.
   */
  async signIn(
    email: string,
    password: string,
    ip?: string,
    userAgent?: string,
  ): Promise<AuthResult> {
    // 1. Check rate limit
    await this.rateLimit.checkLoginAttempts(email);

    const client = this.supabaseService.getClient();

    // 2. Attempt authentication
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      this.logger.warn(`Login failed for ${email}: ${error.message}`);
      await this.rateLimit.recordFailedAttempt(email);
      this.rateLimit.recordLoginAttemptToDb(email, false, ip, userAgent).catch(() => {});

      // Email confirmed check
      if (error.message.toLowerCase().includes('email not confirmed')) {
        throw new UnauthorizedException(
          'Verificá tu email antes de iniciar sesión. Revisá tu bandeja de entrada',
        );
      }

      // Standardize generic error to prevent user enumeration
      throw new UnauthorizedException('Email o contraseña incorrectos');
    }

    if (!data.user || !data.session) {
      throw new UnauthorizedException('No se pudo iniciar sesión');
    }

    // 3. Success -> Clear rate limit and audit
    await this.rateLimit.clearLoginAttempts(email);
    this.rateLimit.recordLoginAttemptToDb(email, true, ip, userAgent).catch(() => {});

    const profile = await this.getUserProfile(data.user.id);

    // 4. Handle 2FA
    if (profile.two_factor_enabled) {
      const tempToken = await this.twoFactor.createTempToken(
        data.user.id,
        data.session.access_token,
      );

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
   */
  async getUserProfile(userId: string): Promise<DbProfile> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('profiles')
      .select(
        'id, full_name, email, phone, address, role, two_factor_enabled, totp_secret, backup_codes, created_at, updated_at',
      )
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error consultando perfil ${userId}: ${error.message}`);
      throw new InternalServerErrorException('Error recuperando perfil');
    }

    if (!data) {
      this.logger.warn(`Intento de login para usuario sin perfil: ${userId}`);
      throw new UnauthorizedException('El perfil de usuario no existe. Contacte al administrador.');
    }

    return data as DbProfile;
  }

  /**
   * Setea la cookie HttpOnly para persistencia absoluta (8 horas de sesión).
   * sameSite: 'none' + secure: true es OBLIGATORIO para cross-origin auth
   * (frontend en Vercel, backend en Railway = dominios distintos).
   * sameSite: 'strict' bloqueaba la cookie en TODAS las requests cross-origin,
   * causando 401 en /profiles/me y endpoints autenticados.
   * Seguridad: CORS whitelist + httpOnly mitigan CSRF sin sameSite: strict.
   * En desarrollo: sameSite: 'lax' + secure: false (HTTP localhost).
   */
  setSessionCookie(res: Response, token: string): void {
    const isProduction = process.env['NODE_ENV'] === 'production';
    res.cookie('marta_session', token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'none' : 'lax',
      maxAge: 8 * 3600 * 1000, // 8 horas de sesión
      path: '/',
      priority: 'high',
    });
  }

  clearSessionCookie(res: Response): void {
    const isProduction = process.env['NODE_ENV'] === 'production';
    res.clearCookie('marta_session', {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'none' : 'lax',
      path: '/',
      priority: 'high',
    });
  }

  async validateSession(token: string): Promise<ValidateSessionResult> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user)
      throw new UnauthorizedException('Tu sesión expiró. Iniciá sesión de nuevo.');

    const profile = await this.getUserProfile(data.user.id);
    return {
      id: data.user.id,
      email: data.user.email,
      email_confirmed: !!data.user.email_confirmed_at, // Booleano para el Front
      profile: { ...profile, totp_secret: null, backup_codes: null },
    };
  }

  /**
   * Genera la URL de OAuth de Supabase para el proveedor indicado.
   * redirectTo apunta al endpoint /auth/callback del backend (BFF).
   */
  async getOAuthUrl(provider: string, callbackBaseUrl?: string): Promise<string> {
    const client = this.supabaseService.getClient();
    const backendUrl = callbackBaseUrl ?? process.env['BACKEND_URL'] ?? 'http://localhost:3000';
    const { data, error } = await client.auth.signInWithOAuth({
      provider: provider as 'google' | 'apple' | 'github',
      options: {
        redirectTo: `${backendUrl}/auth/callback`,
        skipBrowserRedirect: true,
      },
    });

    if (error || !data?.url) {
      this.logger.error(`Error generating OAuth URL for ${provider}: ${error?.message}`);
      throw new InternalServerErrorException('Error al iniciar autenticación social');
    }

    return data.url;
  }

  /**
   * Intercambia el código de Supabase por una sesión y devuelve el perfil.
   */
  async exchangeCodeForSession(code: string): Promise<AuthResult> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client.auth.exchangeCodeForSession(code);

    if (error || !data.session || !data.user) {
      this.logger.error(`Error exchanging code for session: ${error?.message}`);
      throw new UnauthorizedException('Código de autenticación inválido o expirado');
    }

    // Usamos el access_token obtenido para cargar el perfil
    return this.socialSignIn(data.session.access_token);
  }

  /**
   * Valida un token de Supabase OAuth (Google/Apple) y devuelve sesión + perfil.
   * El perfil normalmente ya existe por el trigger handle_new_user en Supabase.
   * Si por alguna razón el trigger falló, creamos el perfil aquí como fallback.
   */
  async socialSignIn(accessToken: string): Promise<AuthResult> {
    const client = this.supabaseService.getClient();

    const { data, error } = await client.auth.getUser(accessToken);
    if (error || !data.user) {
      this.logger.warn(`Social login failed: ${error?.message ?? 'no user'}`);
      throw new UnauthorizedException('Token OAuth inválido o expirado');
    }

    const user = data.user;
    const adminClient = this.supabaseService.getAdminClient();

    // Check if profile exists; if not, upsert a fallback (trigger may have failed)
    const { data: existingProfile } = await adminClient
      .from('profiles')
      .select('id')
      .eq('id', user.id)
      .maybeSingle();

    if (!existingProfile) {
      this.logger.warn(`Social login: no profile found for ${user.id}, creating fallback profile`);
      const fullName =
        (user.user_metadata?.['full_name'] as string | undefined) ??
        (user.user_metadata?.['name'] as string | undefined) ??
        user.email ??
        'Usuario';
      const { error: upsertError } = await adminClient.from('profiles').insert({
        id: user.id,
        email: user.email,
        full_name: fullName,
        role: 'user',
      });
      if (upsertError) {
        this.logger.error(
          `Failed to create fallback profile for ${user.id}: ${upsertError.message}`,
        );
        throw new InternalServerErrorException('Error al crear el perfil de usuario');
      }
    }

    const profile = await this.getUserProfile(user.id);

    this.logger.info(
      `Social login exitoso para: ${user.email} (${user.app_metadata?.['provider']})`,
    );

    return {
      user: {
        id: user.id,
        email: user.email,
        email_confirmed_at: user.email_confirmed_at,
      },
      session: {
        access_token: accessToken,
        expires_at: undefined,
      },
      profile: { ...profile, totp_secret: null, backup_codes: null },
    };
  }

  async register(dto: RegisterDto): Promise<SignUpResult> {
    return this.signUp(dto);
  }

  async forgotPassword(email: string): Promise<{ message: string }> {
    const client = this.supabaseService.getClient();
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: `${process.env['FRONTEND_URL'] ?? 'https://martasubliarte.com'}/reset-password`,
    });
    // Always return success to prevent email enumeration
    if (error) this.logger.warn(`Forgot password error: ${error.message}`);
    return {
      message: 'Si el email está registrado, recibirás un enlace para restablecer tu contraseña.',
    };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    const adminClient = this.supabaseService.getAdminClient();

    // 1. Get user email to verify current password
    const { data: userData } = await adminClient.auth.admin.getUserById(userId);
    if (!userData?.user?.email) {
      throw new InternalServerErrorException('No se pudo verificar el usuario.');
    }

    // 2. Validate current password by attempting sign-in
    const client = this.supabaseService.getClient();
    const { error: signInError } = await client.auth.signInWithPassword({
      email: userData.user.email,
      password: currentPassword,
    });

    if (signInError) {
      this.logger.warn(`Change password: wrong current password for user ${userId}`);
      throw new UnauthorizedException('La contraseña actual es incorrecta');
    }

    // 3. Update password via admin API
    const { error: updateError } = await adminClient.auth.admin.updateUserById(userId, {
      password: newPassword,
    });

    if (updateError) {
      this.logger.error(`Change password error for ${userId}: ${updateError.message}`);
      throw new InternalServerErrorException('Error al actualizar la contraseña');
    }

    this.logger.info(`Credentials updated for user ${userId}`);
    return { message: 'Contraseña actualizada correctamente' };
  }

  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    const client = this.supabaseService.getClient();
    // Verify the recovery token and set new password
    const { error: verifyError } = await client.auth.verifyOtp({
      token_hash: token,
      type: 'recovery',
    });
    if (verifyError)
      throw new UnauthorizedException(
        'El enlace de recuperación es inválido o ya expiró. Solicitá uno nuevo.',
      );

    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) throw new InternalServerErrorException('Error al actualizar la contraseña');
    return { message: 'Contraseña actualizada exitosamente.' };
  }

  async resendVerification(email: string): Promise<{ message: string }> {
    const client = this.supabaseService.getAdminClient();

    // 1. Recuperar el nombre del usuario desde el perfil
    const { data: profileData } = await client
      .from('profiles')
      .select('full_name')
      .eq('email', email)
      .maybeSingle();

    const name = profileData?.full_name ?? email;

    // 2. Generar el link de verificación oficial vía Admin API.
    // Se usa 'magiclink' porque 'signup' requiere password (que no se almacena en backend).
    // Al hacer click, Supabase confirma el email y autentica al usuario directamente.
    const adminClient = this.supabaseService.getAdminClient();
    const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
      type: 'magiclink',
      email,
      options: {
        redirectTo: process.env['FRONTEND_URL'] ?? 'https://martasubliarte.com',
      },
    });

    if (linkError || !linkData?.properties?.action_link) {
      this.logger.warn(
        `resendVerification: error generando link para ${email}: ${linkError?.message}`,
      );
      // Respuesta genérica para evitar enumeración de emails
      return {
        message: 'Si el email existe, se reenviará el correo de verificación.',
      };
    }

    // 3. Enviar el email personalizado vía Resend
    await this.notificationsService
      .sendVerificationEmail(email, name, linkData.properties.action_link)
      .catch((e) => this.logger.error(`resendVerification: error enviando email a ${email}: ${e}`));

    return {
      message: 'Si el email existe, se reenviará el correo de verificación.',
    };
  }

  async refreshSession(currentToken: string): Promise<{ access_token: string }> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client.auth.refreshSession();
    if (error || !data.session) {
      // Try with the token directly
      const { data: userData } = await client.auth.getUser(currentToken);
      if (!userData.user)
        throw new UnauthorizedException('Tu sesión expiró. Iniciá sesión de nuevo.');
      throw new UnauthorizedException('No se pudo refrescar la sesión. Iniciá sesión de nuevo.');
    }
    return { access_token: data.session.access_token };
  }

  // ─── 2FA Methods ─────────────────────────────────────────────────────

  // ─── 2FA (delegated to Auth2FAService) ──────────────────────────────────

  /**
   * Facade for Auth2FAService.generateSecret — keeps public API backward compatible.
   */
  async generate2FASecret(userId: string): Promise<Setup2FAResult> {
    return this.twoFactor.generateSecret(userId);
  }

  /**
   * Facade for Auth2FAService.enable — keeps public API backward compatible.
   */
  async enable2FA(userId: string, token: string, secret: string): Promise<Enable2FAResult> {
    return this.twoFactor.enable(userId, token, secret);
  }

  /**
   * 2FA login step — verifies code and reconstructs AuthResult with access token.
   */
  async verify2FA(tempToken: string, token: string): Promise<AuthResult> {
    const { userId, accessToken, profile } = await this.twoFactor.verify(tempToken, token, (id) =>
      this.getUserProfile(id),
    );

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
   * Facade for Auth2FAService.disable — fetches profile then delegates.
   */
  async disable2FA(userId: string, token: string): Promise<{ message: string }> {
    const profile = await this.getUserProfile(userId);
    return this.twoFactor.disable(userId, token, profile);
  }
}
