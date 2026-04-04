import {
  Injectable,
  UnauthorizedException,
  InternalServerErrorException,
  BadRequestException,
  HttpException,
  HttpStatus,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { generateSecret, generateURI, verifySync } from 'otplib';
import * as QRCode from 'qrcode';
import * as crypto from 'crypto';

// Shim for otplib v13 to maintain compatibility with older 'authenticator' pattern
const authenticator = {
  generateSecret: (): string => generateSecret(),
  keyuri: (user: string, service: string, secret: string): string =>
    generateURI({ label: user, issuer: service, secret }),
  verify: (opts: { token: string; secret: string }): boolean =>
    verifySync(opts).valid,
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

@Injectable()
export class AuthService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuthService.name);
  private cleanupInterval: NodeJS.Timeout;

  // In-memory store for temp tokens (short-lived, for 2FA verification during login)
  private readonly tempTokenStore = new Map<
    string,
    { userId: string; accessToken: string; expiresAt: number }
  >();

  // In-memory login attempt tracker (anti-brute-force)
  private readonly loginAttempts = new Map<
    string,
    { count: number; lastAttempt: number }
  >();
  private readonly MAX_LOGIN_ATTEMPTS = 3;
  private readonly LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly notificationsService: NotificationsService,
  ) {}

  onModuleInit(): void {
    // Cleanup expired temp tokens every 5 minutes
    this.cleanupInterval = setInterval(
      () => {
        const now = Date.now();
        for (const [key, value] of this.tempTokenStore) {
          if (value.expiresAt < now) this.tempTokenStore.delete(key);
        }
      },
      5 * 60 * 1000,
    );
  }

  onModuleDestroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
  }

  private checkLoginAttempts(email: string): void {
    const now = Date.now();
    const record = this.loginAttempts.get(email);

    if (record) {
      // Reset after lockout period has expired
      if (now - record.lastAttempt > this.LOCKOUT_MS) {
        this.loginAttempts.delete(email);
        return;
      }
      if (record.count >= this.MAX_LOGIN_ATTEMPTS) {
        throw new HttpException(
          'Cuenta bloqueada temporalmente. Intentá en 15 minutos',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
  }

  private recordFailedAttempt(email: string): void {
    const now = Date.now();
    const existing = this.loginAttempts.get(email);
    const record = existing ?? { count: 0, lastAttempt: now };
    this.loginAttempts.set(email, {
      count: record.count + 1,
      lastAttempt: now,
    });
  }

  private clearLoginAttempts(email: string): void {
    this.loginAttempts.delete(email);
  }

  /**
   * Registro Profesional 10/10:
   * 1. Crea el usuario manualmente vía Admin API (sin enviar email de Supabase).
   * 2. Genera un link de confirmación oficial.
   * 3. Envía un email personalizado desde el Backend con ese link.
   */
  async signUp(dto: RegisterDto): Promise<SignUpResult> {
    const adminClient = this.supabaseService.getAdminClient();

    this.logger.log(`Iniciando registro para: ${dto.email}`);

    // 1. Crear el usuario manualmente
    const { data: userData, error: createError } =
      await adminClient.auth.admin.createUser({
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
      this.logger.error(
        `Error creando usuario en Auth: ${createError.message}`,
      );
      if (
        createError.message.includes('already been registered') ||
        createError.message.includes('already exists')
      ) {
        throw new BadRequestException(
          'Ya existe una cuenta con ese email. Iniciá sesión o recuperá tu contraseña.',
        );
      }
      throw new BadRequestException(
        'No se pudo crear la cuenta. Verificá los datos e intentá de nuevo.',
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
    const { data: linkData, error: linkError } =
      await adminClient.auth.admin.generateLink({
        type: 'signup',
        email: dto.email,
        password: dto.password, // Requerido para el tipo 'signup'
        options: {
          redirectTo:
            process.env['FRONTEND_URL'] ?? 'https://martasubliarte.com',
        },
      });

    if (linkError || !linkData.properties?.action_link) {
      this.logger.error(
        `Error generando link de verificación: ${linkError?.message}`,
      );
      // Si el link falla, al menos el usuario ya existe, pero el flujo se rompe
      throw new InternalServerErrorException(
        'Error al generar el enlace de verificación',
      );
    }

    // 3. Enviar el email personalizado
    await this.notificationsService
      .sendVerificationEmail(
        dto.email,
        dto.fullName,
        linkData.properties.action_link,
      )
      .catch((e) =>
        this.logger.error(`Error al encolar email de verificación: ${e}`),
      );

    this.logger.log(
      `Usuario creado y email de verificación encolado para: ${dto.email}`,
    );

    return {
      user: userData.user,
      message:
        'Cuenta creada. Por favor revisa tu email para confirmar tu cuenta.',
    };
  }

  /**
   * Persists login attempt to the database for audit trail.
   */
  private async recordLoginAttemptToDb(
    email: string,
    success: boolean,
    ip?: string,
    userAgent?: string,
  ): Promise<void> {
    try {
      const adminClient = this.supabaseService.getAdminClient();
      await adminClient.from('login_attempts').insert({
        email,
        success,
        ip_address: ip ?? null,
        user_agent: userAgent ?? null,
      });
    } catch (e) {
      this.logger.error(
        `Failed to record login attempt: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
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
    // Check rate limit before attempting auth
    this.checkLoginAttempts(email);

    const adminClient = this.supabaseService.getAdminClient();
    const client = this.supabaseService.getClient();

    // Differentiate error (per user request, ignoring standard security practices)
    const { data: profileData, error: profileError } = await adminClient
      .from('profiles')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    if (profileError) {
      this.logger.error(`Error checking profile: ${profileError.message}`);
    } else if (!profileData) {
      this.recordFailedAttempt(email);
      this.recordLoginAttemptToDb(email, false, ip, userAgent).catch(() => {});
      throw new UnauthorizedException('Email o contraseña incorrectos');
    }

    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      this.logger.warn(`Login failed for ${email}: ${error.message}`);
      this.recordFailedAttempt(email);
      this.recordLoginAttemptToDb(email, false, ip, userAgent).catch(() => {});

      if (error.message.includes('Email not confirmed')) {
        throw new UnauthorizedException(
          'Verificá tu email antes de iniciar sesión. Revisá tu bandeja de entrada',
        );
      }

      // If we are here and the error is Invalid credentials, return generic message
      if (error.message.includes('Invalid login credentials')) {
        throw new UnauthorizedException('Email o contraseña incorrectos');
      }

      throw new UnauthorizedException(
        'Error al iniciar sesión. Intentá de nuevo más tarde.',
      );
    }

    if (!data.user || !data.session) {
      throw new UnauthorizedException('No se pudo iniciar sesión');
    }

    // Successful auth — clear any prior failed attempts
    this.clearLoginAttempts(email);
    this.recordLoginAttemptToDb(email, true, ip, userAgent).catch(() => {});

    const profile = await this.getUserProfile(data.user.id);

    // Check if 2FA is enabled
    if (profile.two_factor_enabled) {
      // Generate a short-lived temp token for 2FA verification
      const tempToken = crypto.randomBytes(32).toString('hex');
      this.tempTokenStore.set(tempToken, {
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
      throw new UnauthorizedException(
        'El perfil de usuario no existe. Contacte al administrador.',
      );
    }

    return data as DbProfile;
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
    if (error || !data.user)
      throw new UnauthorizedException(
        'Tu sesión expiró. Iniciá sesión de nuevo.',
      );

    const profile = await this.getUserProfile(data.user.id);
    return {
      id: data.user.id,
      email: data.user.email,
      email_confirmed: !!data.user.email_confirmed_at, // Booleano para el Front
      profile: { ...profile, totp_secret: null, backup_codes: null },
    };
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
      this.logger.warn(
        `Social login: no profile found for ${user.id}, creating fallback profile`,
      );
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
        throw new InternalServerErrorException(
          'Error al crear el perfil de usuario',
        );
      }
    }

    const profile = await this.getUserProfile(user.id);

    this.logger.log(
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
      message:
        'Si el email está registrado, recibirás un enlace para restablecer tu contraseña.',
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
      throw new InternalServerErrorException(
        'No se pudo verificar el usuario.',
      );
    }

    // 2. Validate current password by attempting sign-in
    const client = this.supabaseService.getClient();
    const { error: signInError } = await client.auth.signInWithPassword({
      email: userData.user.email,
      password: currentPassword,
    });

    if (signInError) {
      this.logger.warn(
        `Change password: wrong current password for user ${userId}`,
      );
      throw new UnauthorizedException('La contraseña actual es incorrecta');
    }

    // 3. Update password via admin API
    const { error: updateError } = await adminClient.auth.admin.updateUserById(
      userId,
      {
        password: newPassword,
      },
    );

    if (updateError) {
      this.logger.error(
        `Change password error for ${userId}: ${updateError.message}`,
      );
      throw new InternalServerErrorException(
        'Error al actualizar la contraseña',
      );
    }

    this.logger.log(`Password changed successfully for user ${userId}`);
    return { message: 'Contraseña actualizada correctamente' };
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
      throw new UnauthorizedException(
        'El enlace de recuperación es inválido o ya expiró. Solicitá uno nuevo.',
      );

    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error)
      throw new InternalServerErrorException(
        'Error al actualizar la contraseña',
      );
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
    const { data: linkData, error: linkError } =
      await adminClient.auth.admin.generateLink({
        type: 'magiclink',
        email,
        options: {
          redirectTo:
            process.env['FRONTEND_URL'] ?? 'https://martasubliarte.com',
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
      .catch((e) =>
        this.logger.error(
          `resendVerification: error enviando email a ${email}: ${e}`,
        ),
      );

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
          'Tu sesión expiró. Iniciá sesión de nuevo.',
        );
      throw new UnauthorizedException(
        'No se pudo refrescar la sesión. Iniciá sesión de nuevo.',
      );
    }
    return { access_token: data.session.access_token };
  }

  // ─── 2FA Methods ─────────────────────────────────────────────────────

  /**
   * Genera un secreto TOTP y QR code para configurar 2FA.
   * El secreto NO se persiste hasta que el usuario lo verifica.
   */
  async generate2FASecret(userId: string): Promise<Setup2FAResult> {
    const adminClient = this.supabaseService.getAdminClient();
    const { data: user } = await adminClient.auth.admin.getUserById(userId);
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

    // Persist to database — admin client for write operations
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
    const stored = this.tempTokenStore.get(tempToken);
    if (!stored || stored.expiresAt < Date.now()) {
      if (stored) this.tempTokenStore.delete(tempToken);
      throw new UnauthorizedException(
        'La sesión de verificación expiró. Iniciá sesión de nuevo',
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
        // Remove used backup code — admin client for write operations
        const updatedCodes = [...profile.backup_codes];
        updatedCodes.splice(codeIndex, 1);

        const adminClient = this.supabaseService.getAdminClient();
        await adminClient
          .from('profiles')
          .update({ backup_codes: updatedCodes })
          .eq('id', userId);
      }
    }

    if (!isValid) {
      throw new UnauthorizedException('Código de verificación incorrecto');
    }

    // Clean up temp token
    this.tempTokenStore.delete(tempToken);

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
}
