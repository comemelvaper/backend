import {
  Controller,
  Post,
  Body,
  Res,
  Get,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import type { Response, Request } from 'express';

interface LoginResponse {
  user: { id: string; email?: string };
  message: string;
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
interface LoginResponse {
  user: { id: string; email?: string; email_confirmed_at?: string };
  profile: DbProfile;
  access_token: string;
  expires_at?: number;
  message: string;
}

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
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const { email, password } = body;
    const data = await this.authService.signIn(email, password);

    // Opcional: seguimos seteando la cookie como respaldo (Defense in Depth)
    this.authService.setSessionCookie(res, data.session.access_token);

    return {
      user: data.user,
      profile: data.profile,
      access_token: data.session.access_token,
      expires_at: data.session.expires_at,
      message: 'Login exitoso',
    };
  }

  @Post('register')
  @Throttle({ short: { ttl: 3600000, limit: 3 } })
  @ApiOperation({ summary: 'Registrar nuevo usuario' })
  @ApiResponse({ status: 201, description: 'Usuario registrado' })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  async register(@Body() dto: RegisterDto) {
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
    if (!token) throw new UnauthorizedException('Sin sesión activa');
    const { access_token } = await this.authService.refreshSession(token);
    this.authService.setSessionCookie(res, access_token);
    return { message: 'Sesión refrescada' };
  }

  /**
   * Valida si el usuario tiene una sesión activa mediante la cookie.
   */
  @Get('session')
  @ApiOperation({ summary: 'Verificar sesión activa' })
  @ApiResponse({ status: 200, description: 'Sesión válida' })
  @ApiResponse({ status: 401, description: 'Sin sesión activa' })
  async checkSession(@Req() req: CookieRequest): Promise<SessionResponse> {
    const token = req.cookies['marta_session'];
    if (!token) throw new UnauthorizedException('Sin sesión activa');

    return this.authService.validateSession(token);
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
}
