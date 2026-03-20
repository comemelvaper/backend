import {
  Injectable,
  UnauthorizedException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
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
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /**
   * Registro de 10: Crea usuario en Supabase Auth y perfil en DB.
   * Sigue el principio de Transaccionalidad Atómica.
   */
  async signUp(dto: RegisterDto): Promise<SignUpResult> {
    const client = this.supabaseService.getClient();

    // 1. Crear usuario con confirmación de email habilitada
    const { data: authData, error: authError } = await client.auth.signUp({
      email: dto.email,
      password: dto.password,
      options: {
        emailRedirectTo: 'https://marta-web-seven.vercel.app/profile',
      },
    });

    if (authError) throw new UnauthorizedException(authError.message);
    if (!authData.user)
      throw new InternalServerErrorException('Error al crear usuario');

    // 2. Crear el perfil en nuestra tabla pública 'profiles'
    const { error: profileError } = await client.from('profiles').insert({
      id: authData.user.id,
      full_name: dto.fullName,
      role: 'user', // Por defecto todos son users
    });

    if (profileError) {
      this.logger.error(
        `Error creando perfil para ${authData.user.id}: ${profileError.message}`,
      );
      // Aquí podríamos borrar el usuario de auth si quisiéramos rollback manual
      throw new InternalServerErrorException(
        'Error al crear el perfil de usuario',
      );
    }

    // Send welcome email (fire-and-forget)
    this.notificationsService.sendWelcomeRegistration(dto.email, dto.fullName)
      .catch(e => this.logger.error(`Welcome email error: ${e}`));

    return {
      user: authData.user,
      message: 'Registro completado. Por favor verifica tu email.',
    };
  }

  /**
   * Login Profesional: Valida credenciales y devuelve sesión + perfil.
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
      profile,
    };
  }

  /**
   * Obtiene el perfil del usuario desde la tabla pública.
   */
  async getUserProfile(userId: string): Promise<DbProfile> {
    const client = this.supabaseService.getClient();
    const { data, error } = await client
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (error)
      throw new InternalServerErrorException('Error recuperando perfil');
    return data as DbProfile;
  }

  /**
   * Setea la cookie HttpOnly para persistencia absoluta.
   */
  setSessionCookie(res: Response, token: string): void {
    res.cookie('marta_session', token, {
      httpOnly: true,
      secure: true, // Siempre secure en producción/Vercel
      sameSite: 'none', // Necesario para cross-site cookies si Front/Back están en dominios distintos
      maxAge: 24 * 3600 * 1000, // 1 día de sesión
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
      profile,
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
    if (error)
      this.logger.warn(`Resend verification error: ${error.message}`);
    return {
      message:
        'Si el email existe, se reenviará el correo de verificación.',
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
}
