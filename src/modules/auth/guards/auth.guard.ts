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
 * @guard SoftAuthGuard
 * @description Like SupabaseAuthGuard but never throws 401.
 * When no token is present or the token is invalid, req.user is set to null
 * and the request proceeds. Use on endpoints that return empty data for
 * anonymous users instead of 401 (eliminates browser console errors and
 * race conditions immediately after login).
 */
@Injectable()
export class SoftAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    let token = this.extractTokenFromHeader(request);
    if (!token) token = request.cookies['marta_session'];

    if (!token) {
      request.user = null as unknown as AuthenticatedUser;
      return true;
    }

    try {
      request.user = await this.authService.validateSession(token);
    } catch {
      request.user = null as unknown as AuthenticatedUser;
    }

    return true;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const authHeader = request.headers.authorization;
    if (!authHeader) return undefined;
    const [type, token] = authHeader.split(' ');
    return type === 'Bearer' ? token : undefined;
  }
}

interface AdminCacheEntry {
  isDisabled: boolean;
  expiresAt: number;
}

/**
 * @guard AdminGuard
 * @description Solo permite el paso si el usuario tiene rol 'admin' y la cuenta no fue deshabilitada.
 * Incluye caché in-memory con TTL de 5 minutos para evitar una DB query por request.
 * No Redis (regla del proyecto) — in-memory es correcto para un guard de rol.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  private readonly logger = new Logger(AdminGuard.name);
  private readonly CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

  /** In-memory cache: userId → { isDisabled, expiresAt } */
  private readonly disabledCache = new Map<string, AdminCacheEntry>();

  constructor(private readonly supabaseService: SupabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (user?.profile?.role !== 'admin') {
      throw new ForbiddenException(
        'Acceso denegado: Se requieren permisos de administrador.',
      );
    }

    const isDisabled = await this.checkIsDisabled(user.id);
    if (isDisabled) {
      throw new UnauthorizedException('Cuenta deshabilitada');
    }

    return true;
  }

  /**
   * Returns whether the admin account is disabled, using an in-memory TTL cache
   * to avoid hitting the DB on every request.
   */
  private async checkIsDisabled(userId: string): Promise<boolean> {
    const cached = this.disabledCache.get(userId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.isDisabled;
    }

    // Cache miss or expired — query the database
    try {
      const client = this.supabaseService.getAdminClient();
      const { data: profile, error } = await client
        .from('profiles')
        .select('is_disabled')
        .eq('id', userId)
        .single();

      if (error) {
        this.logger.warn(
          `Could not verify admin account status for user ${userId}: ${error.message}`,
        );
        throw new ForbiddenException(
          'No se pudo verificar el estado de la cuenta.',
        );
      }

      const isDisabled =
        (profile as { is_disabled?: boolean })?.is_disabled === true;

      this.disabledCache.set(userId, {
        isDisabled,
        expiresAt: Date.now() + this.CACHE_TTL_MS,
      });

      return isDisabled;
    } catch (e) {
      if (e instanceof ForbiddenException || e instanceof UnauthorizedException)
        throw e;
      this.logger.error(
        `AdminGuard DB check failed: ${e instanceof Error ? e.message : String(e)}`,
      );
      // Do not silently swallow unknown errors — deny access
      throw new ForbiddenException(
        'No se pudo verificar el estado de la cuenta.',
      );
    }
  }

  /**
   * Evicts a user from the cache immediately (e.g., after disabling an account).
   * Call this from AdminService when disabling an account to bypass the TTL.
   */
  invalidateCache(userId: string): void {
    this.disabledCache.delete(userId);
  }
}
