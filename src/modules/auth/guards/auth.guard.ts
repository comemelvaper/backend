import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth.service';

interface AuthenticatedUser {
  id: string;
  email: string | undefined;
  email_confirmed: boolean;
  profile: {
    role: string;
  };
}

interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
  cookies: Record<string, string>;
}

/**
 * @guard SupabaseAuthGuard
 * @description Valida la sesión mediante Header Bearer o Cookie.
 */
@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    // Extracción híbrida de token (Bearer Header > Cookie)
    let token = this.extractTokenFromHeader(request);
    if (!token) {
      token = request.cookies['marta_session'];
    }

    if (!token) {
      throw new UnauthorizedException('Inicia sesión para continuar');
    }

    try {
      const user = await this.authService.validateSession(token);

      // BLOQUEO: Si el email no está confirmado
      if (!user.email_confirmed) {
        throw new ForbiddenException(
          'Debes confirmar tu correo electrónico antes de operar.',
        );
      }

      request.user = user;
      return true;
    } catch (e) {
      if (
        e instanceof UnauthorizedException ||
        e instanceof ForbiddenException
      ) {
        throw e;
      }
      throw new UnauthorizedException('Sesión expirada o inválida');
    }
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const authHeader = request.headers.authorization;
    if (!authHeader) return undefined;
    const [type, token] = authHeader.split(' ');
    return type === 'Bearer' ? token : undefined;
  }
}

/**
 * @guard AdminGuard
 * @description Solo permite el paso si el usuario tiene rol 'admin'.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (user?.profile?.role !== 'admin') {
      throw new ForbiddenException(
        'Acceso denegado: Se requieren permisos de administrador.',
      );
    }
    return true;
  }
}
