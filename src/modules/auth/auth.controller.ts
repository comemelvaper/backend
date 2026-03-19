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
import { AuthService } from './auth.service';
import type { Response, Request } from 'express';

interface LoginBody {
  email: string;
  password: string;
}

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
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * Proxy de Login: Valida con Supabase y setea la Cookie HttpOnly.
   */
  @Post('login')
  @ApiOperation({ summary: 'Iniciar sesión' })
  @ApiResponse({ status: 200, description: 'Login exitoso' })
  @ApiResponse({ status: 401, description: 'Credenciales inválidas' })
  async login(
    @Body() body: LoginBody,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const { email, password } = body;
    const data = await this.authService.signIn(email, password);

    this.authService.setSessionCookie(res, data.session.access_token);
    return { user: data.user, message: 'Login exitoso' };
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
