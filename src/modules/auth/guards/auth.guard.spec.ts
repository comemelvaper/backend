import { Test, TestingModule } from '@nestjs/testing';
import { SupabaseAuthGuard, SoftAuthGuard, AdminGuard } from './auth.guard';
import { AuthService } from '../auth.service';
import { SupabaseService } from '../../../common/supabase/supabase.service';
import { ExecutionContext, UnauthorizedException, ForbiddenException } from '@nestjs/common';

describe('AuthGuards', () => {
  let authService: AuthService;
  let supabaseService: SupabaseService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: { validateSession: jest.fn() },
        },
        {
          provide: SupabaseService,
          useValue: { getAdminClient: jest.fn() },
        },
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
    supabaseService = module.get<SupabaseService>(SupabaseService);
  });

  describe('SupabaseAuthGuard', () => {
    let guard: SupabaseAuthGuard;

    beforeEach(() => {
      guard = new SupabaseAuthGuard(authService);
    });

    it('should be defined', () => {
      expect(guard).toBeDefined();
    });

    it('should allow if valid Bearer token', async () => {
      const context = createMockContext('Bearer token');
      (authService.validateSession as jest.Mock).mockResolvedValue({ email_confirmed: true });
      const result = await guard.canActivate(context);
      expect(result).toBe(true);
      expect(context.switchToHttp().getRequest().user).toBeDefined();
    });

    it('should allow if valid Cookie token', async () => {
      const context = createMockContext(undefined, { marta_session: 'cookie-tok' });
      (authService.validateSession as jest.Mock).mockResolvedValue({ email_confirmed: true });
      const result = await guard.canActivate(context);
      expect(result).toBe(true);
    });

    it('should throw UnauthorizedException if no token', async () => {
      const context = createMockContext();
      await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    });

    it('should throw ForbiddenException if email not confirmed', async () => {
      const context = createMockContext('Bearer tok');
      (authService.validateSession as jest.Mock).mockResolvedValue({ email_confirmed: false });
      await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    });

    it('should throw UnauthorizedException if session invalid', async () => {
      const context = createMockContext('Bearer tok');
      (authService.validateSession as jest.Mock).mockRejectedValue(new Error('Invalid'));
      await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('SoftAuthGuard', () => {
    let guard: SoftAuthGuard;

    beforeEach(() => {
      guard = new SoftAuthGuard(authService);
    });

    it('should set user to null if no token', async () => {
      const context = createMockContext();
      const result = await guard.canActivate(context);
      expect(result).toBe(true);
      expect(context.switchToHttp().getRequest().user).toBeNull();
    });

    it('should set user if valid token', async () => {
      const context = createMockContext('Bearer tok');
      (authService.validateSession as jest.Mock).mockResolvedValue({ id: 'u1' });
      await guard.canActivate(context);
      expect(context.switchToHttp().getRequest().user).toEqual({ id: 'u1' });
    });

    it('should set user to null if token invalid', async () => {
      const context = createMockContext('Bearer tok');
      (authService.validateSession as jest.Mock).mockRejectedValue(new Error('Invalid'));
      await guard.canActivate(context);
      expect(context.switchToHttp().getRequest().user).toBeNull();
    });
  });

  describe('AdminGuard', () => {
    let guard: AdminGuard;

    beforeEach(() => {
      guard = new AdminGuard(supabaseService);
    });

    it('should throw Forbidden if not admin', async () => {
      const context = createMockContext(undefined, {}, { profile: { role: 'user' } });
      await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    });

    it('should allow if admin and not disabled', async () => {
      const context = createMockContext(undefined, {}, { id: 'u1', profile: { role: 'admin' } });
      const mockAdminClient = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { is_disabled: false }, error: null }),
      };
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      const result = await guard.canActivate(context);
      expect(result).toBe(true);
    });

    it('should throw Unauthorized if disabled', async () => {
      const context = createMockContext(undefined, {}, { id: 'u1', profile: { role: 'admin' } });
      const mockAdminClient = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { is_disabled: true }, error: null }),
      };
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    });

    it('should use cache for isDisabled check', async () => {
      const context = createMockContext(undefined, {}, { id: 'u1', profile: { role: 'admin' } });
      const mockAdminClient = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { is_disabled: false }, error: null }),
      };
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      await guard.canActivate(context);
      await guard.canActivate(context);
      expect(mockAdminClient.from).toHaveBeenCalledTimes(1);
    });

    it('should handle DB errors gracefully', async () => {
      const context = createMockContext(undefined, {}, { id: 'u1', profile: { role: 'admin' } });
      const mockAdminClient = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: null, error: { message: 'Fail' } }),
      };
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    });

    it('should allow invalidating cache', () => {
      guard.invalidateCache('u1');
      expect(guard['disabledCache'].has('u1')).toBe(false);
    });

    it('should handle unknown errors in checkIsDisabled', async () => {
      const context = createMockContext(undefined, {}, { id: 'u1', profile: { role: 'admin' } });
      const mockAdminClient = {
        from: jest.fn().mockImplementation(() => {
          throw new Error('Boom');
        }),
      };
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    });
  });
});

function createMockContext(
  authHeader?: string,
  cookies: any = {},
  user: any = null,
): ExecutionContext {
  const request = {
    headers: { authorization: authHeader },
    cookies,
    user,
  };
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}
