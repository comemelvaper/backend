import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth.service';
import { SupabaseService } from '../../../common/supabase/supabase.service';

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
 * @description Solo permite el paso si el usuario tiene rol 'admin' y la cuenta no fue deshabilitada.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  private readonly logger = new Logger(AdminGuard.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (user?.profile?.role !== 'admin') {
      throw new ForbiddenException(
        'Acceso denegado: Se requieren permisos de administrador.',
      );
    }

    // Verify account is not disabled in the profiles table.
    // NOTE: Requires `is_disabled` (boolean, default false) column on the `profiles` table.
    // TODO: Add migration: ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_disabled boolean NOT NULL DEFAULT false;
    try {
      const client = this.supabaseService.getAdminClient();
      const { data: profile, error } = await client
        .from('profiles')
        .select('is_disabled')
        .eq('id', user.id)
        .single();

      if (error) {
        this.logger.warn(
          `Could not verify admin account status for user ${user.id}: ${error.message}`,
        );
        // Fail open only if the column doesn't exist yet (schema not migrated)
        if (
          error.message.includes('column') ||
          error.message.includes('is_disabled')
        ) {
          return true;
        }
        throw new ForbiddenException(
          'No se pudo verificar el estado de la cuenta.',
        );
      }

      if ((profile as { is_disabled?: boolean })?.is_disabled === true) {
        throw new ForbiddenException('Admin access revoked');
      }
    } catch (e) {
      if (e instanceof ForbiddenException) throw e;
      this.logger.error(
        `AdminGuard DB check failed: ${e instanceof Error ? e.message : String(e)}`,
      );
      // Do not silently swallow unknown errors — deny access
      throw new ForbiddenException(
        'No se pudo verificar el estado de la cuenta.',
      );
    }

    return true;
  }
}
