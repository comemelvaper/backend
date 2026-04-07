import {
  Controller,
  Post,
  Body,
  Res,
  Get,
  Req,
  Param,
  Query,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { SupabaseAuthGuard } from './guards/auth.guard';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { SocialLoginDto } from './dto/social-login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { Enable2FADto } from './dto/enable-2fa.dto';
import { Verify2FADto } from './dto/verify-2fa.dto';
import { Disable2FADto } from './dto/disable-2fa.dto';
import type { Response, Request } from 'express';
import type { DbProfile } from '../../common/interfaces/database.interfaces';

interface LoginResponse {
  user: { id: string; email?: string; email_confirmed_at?: string };
  profile: DbProfile;
  expires_at?: number;
  message: string;
  requires_2fa?: boolean;
  temp_token?: string;
}

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string | undefined;
    email_confirmed: boolean;
    profile: DbProfile;
  };
  cookies: Record<string, string>;
}

interface SessionResponse {
  id: string;
  email: string | undefined;
  email_confirmed: boolean;
  profile: {
    id: string;
    full_name: string | null;
    role: string;
  };
}

interface LogoutResponse {
  message: string;
}

interface CookieRequest extends Request {
  cookies: Record<string, string>;
}

/**
 * @controller AuthController
 * @description Gestión de autenticación y sesiones seguras mediante Cookies.
 */
@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * Proxy de Login: Valida con Supabase, setea la Cookie y devuelve el token.
   */
  @Post('login')
  @Throttle({ short: { ttl: 900000, limit: 5 } })
  @ApiOperation({ summary: 'Iniciar sesión' })
  @ApiResponse({ status: 200, description: 'Login exitoso' })
  async login(
    @Body() body: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const { email, password } = body;
    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ??
      req.ip ??
      undefined;
    const userAgent = req.headers['user-agent'] ?? undefined;
    const data = await this.authService.signIn(email, password, ip, userAgent);

    // If 2FA is required, return partial response without setting cookie
    if (data.requires_2fa) {
      return {
        user: data.user,
        profile: data.profile,
        message: 'Se requiere verificación 2FA',
        requires_2fa: true,
        temp_token: data.temp_token,
      };
    }

    // Seteamos la cookie httpOnly — el token NUNCA se expone en el body
    this.authService.setSessionCookie(res, data.session.access_token);

    return {
      user: data.user,
      profile: data.profile,
      expires_at: data.session.expires_at,
      message: 'Login exitoso',
    };
  }

  /**
   * Social Login (Google / Apple via Supabase OAuth).
   * El frontend completa el OAuth con Supabase, obtiene el access_token
   * y lo envía aquí. El backend valida el token, crea/sincroniza el perfil
   * y setea la cookie httpOnly — igual que el login email/password.
   */
  @Post('social-login')
  @Throttle({ short: { ttl: 60000, limit: 10 } })
  @ApiOperation({
    summary: 'Iniciar sesión con proveedor social (Google/Apple)',
  })
  @ApiResponse({ status: 200, description: 'Login social exitoso' })
  @ApiResponse({ status: 401, description: 'Token OAuth inválido' })
  async socialLogin(
    @Body() dto: SocialLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const data = await this.authService.socialSignIn(dto.access_token);
    this.authService.setSessionCookie(res, data.session.access_token);
    return {
      user: data.user,
      profile: data.profile,
      expires_at: data.session.expires_at,
      message: 'Login social exitoso',
    };
  }

  /**
   * Social Login Redirect: Inicia el flujo OAuth con el proveedor indicado.
   * El BFF genera la URL y redirige al usuario a Supabase.
   */
  @Get('login/:provider')
  @ApiOperation({ summary: 'Iniciar flujo OAuth con proveedor social' })
  async socialLoginRedirect(
    @Param('provider') provider: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const proto = (req.headers['x-forwarded-proto'] as string) ?? req.protocol;
    const host =
      (req.headers['x-forwarded-host'] as string) ??
      req.get('host') ??
      'localhost:3000';
    const callbackBaseUrl = `${proto}://${host}`;
    const url = await this.authService.getOAuthUrl(provider, callbackBaseUrl);
    res.redirect(url);
  }

  /**
   * OAuth Callback: Procesa el código devuelto por Supabase.
   * Intercambia el código por sesión, setea la cookie marta_session
   * y redirige al perfil del usuario en el frontend.
   */
  @Get('callback')
  @ApiOperation({ summary: 'Callback de OAuth para procesar el código' })
  async oauthCallback(
    @Query('code') code: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    if (!code) {
      throw new UnauthorizedException(
        'No se proporcionó un código de autenticación',
      );
    }
    const data = await this.authService.exchangeCodeForSession(code);
    this.authService.setSessionCookie(res, data.session.access_token);

    const frontendUrl = process.env['FRONTEND_URL'] ?? 'http://localhost:4200';
    res.redirect(`${frontendUrl}/profile`);
  }

  @Post('register')
  @Throttle({ short: { ttl: 3600000, limit: 3 } })
  @ApiOperation({ summary: 'Registrar nuevo usuario' })
  @ApiResponse({ status: 201, description: 'Usuario registrado' })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  async register(
    @Body() dto: RegisterDto,
  ): Promise<{ user: { id: string; email?: string }; message: string }> {
    return this.authService.signUp(dto);
  }

  @Post('forgot-password')
  @Throttle({ short: { ttl: 3600000, limit: 3 } })
  @ApiOperation({ summary: 'Solicitar restablecimiento de contraseña' })
  @ApiResponse({ status: 200, description: 'Email enviado si existe' })
  async forgotPassword(
    @Body() dto: ForgotPasswordDto,
  ): Promise<{ message: string }> {
    return this.authService.forgotPassword(dto.email);
  }

  @Post('reset-password')
  @Throttle({ short: { ttl: 3600000, limit: 5 } })
  @ApiOperation({ summary: 'Restablecer contraseña con token' })
  @ApiResponse({ status: 200, description: 'Contraseña actualizada' })
  @ApiResponse({ status: 401, description: 'Token inválido' })
  async resetPassword(
    @Body() dto: ResetPasswordDto,
  ): Promise<{ message: string }> {
    return this.authService.resetPassword(dto.token, dto.newPassword);
  }

  @Post('resend-verification')
  @Throttle({ short: { ttl: 3600000, limit: 3 } })
  @ApiOperation({ summary: 'Reenviar email de verificación' })
  @ApiResponse({ status: 200, description: 'Email reenviado si existe' })
  async resendVerification(
    @Body() dto: ForgotPasswordDto,
  ): Promise<{ message: string }> {
    return this.authService.resendVerification(dto.email);
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Refrescar token de sesión' })
  @ApiResponse({ status: 200, description: 'Token refrescado' })
  @ApiResponse({ status: 401, description: 'Sesión expirada' })
  async refresh(
    @Req() req: CookieRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ message: string }> {
    const token = req.cookies['marta_session'];
    if (!token)
      throw new UnauthorizedException(
        'No hay una sesión activa. Iniciá sesión.',
      );
    const { access_token } = await this.authService.refreshSession(token);
    this.authService.setSessionCookie(res, access_token);
    return { message: 'Sesión refrescada correctamente' };
  }

  /**
   * Verifica si el usuario tiene una sesión activa mediante la cookie.
   * Retorna { user: null } con 200 para usuarios anónimos en lugar de 401,
   * evitando errores de consola en el browser y ruido en Search Console.
   */
  @Get('session')
  @ApiOperation({ summary: 'Verificar sesión activa' })
  @ApiResponse({ status: 200, description: 'Sesión válida o usuario anónimo' })
  async checkSession(
    @Req() req: CookieRequest,
  ): Promise<SessionResponse | { user: null }> {
    const token = req.cookies['marta_session'];
    if (!token) return { user: null };

    try {
      return await this.authService.validateSession(token);
    } catch {
      return { user: null };
    }
  }

  /**
   * Cierra la sesión y limpia la cookie.
   */
  @Post('logout')
  @ApiOperation({ summary: 'Cerrar sesión' })
  @ApiResponse({ status: 200, description: 'Sesión cerrada' })
  async logout(
    @Res({ passthrough: true }) res: Response,
  ): Promise<LogoutResponse> {
    this.authService.clearSessionCookie(res);
    return { message: 'Sesión cerrada' };
  }

  @Post('change-password')
  @UseGuards(SupabaseAuthGuard)
  @Throttle({ short: { ttl: 900000, limit: 5 } })
  @ApiOperation({ summary: 'Cambiar contraseña (autenticado)' })
  @ApiResponse({ status: 200, description: 'Contraseña actualizada' })
  @ApiResponse({ status: 401, description: 'Contraseña actual incorrecta' })
  async changePassword(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ChangePasswordDto,
  ): Promise<{ message: string }> {
    return this.authService.changePassword(
      req.user.id,
      dto.currentPassword,
      dto.newPassword,
    );
  }

  // ─── 2FA Endpoints ─────────────────────────────────────────────────

  @Post('2fa/setup')
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({
    summary: 'Generar secreto TOTP y QR code para configurar 2FA',
  })
  @ApiResponse({ status: 200, description: 'QR code generado' })
  async setup2FA(
    @Req() req: AuthenticatedRequest,
  ): Promise<{ secret: string; qrCodeUrl: string; otpauthUrl: string }> {
    return this.authService.generate2FASecret(req.user.id);
  }

  @Post('2fa/enable')
  @UseGuards(SupabaseAuthGuard)
  @Throttle({ short: { ttl: 900000, limit: 5 } })
  @ApiOperation({ summary: 'Verificar código TOTP y habilitar 2FA' })
  @ApiResponse({ status: 200, description: '2FA habilitado' })
  @ApiResponse({ status: 400, description: 'Código inválido' })
  async enable2FA(
    @Req() req: AuthenticatedRequest,
    @Body() dto: Enable2FADto,
  ): Promise<{ backupCodes: string[]; message: string }> {
    return this.authService.enable2FA(req.user.id, dto.token, dto.secret);
  }

  @Post('2fa/verify')
  @Throttle({ short: { ttl: 900000, limit: 5 } })
  @ApiOperation({ summary: 'Verificar código 2FA durante login' })
  @ApiResponse({ status: 200, description: 'Verificación exitosa' })
  @ApiResponse({ status: 401, description: 'Código inválido' })
  async verify2FA(
    @Body() dto: Verify2FADto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const data = await this.authService.verify2FA(dto.tempToken, dto.token);

    // Seteamos la cookie httpOnly — el token NUNCA se expone en el body
    this.authService.setSessionCookie(res, data.session.access_token);

    return {
      user: data.user,
      profile: data.profile,
      expires_at: data.session.expires_at,
      message: 'Login exitoso con 2FA',
    };
  }

  @Post('2fa/disable')
  @UseGuards(SupabaseAuthGuard)
  @Throttle({ short: { ttl: 900000, limit: 5 } })
  @ApiOperation({ summary: 'Deshabilitar 2FA' })
  @ApiResponse({ status: 200, description: '2FA deshabilitado' })
  @ApiResponse({ status: 401, description: 'Código inválido' })
  async disable2FA(
    @Req() req: AuthenticatedRequest,
    @Body() dto: Disable2FADto,
  ): Promise<{ message: string }> {
    return this.authService.disable2FA(req.user.id, dto.token);
  }
}
