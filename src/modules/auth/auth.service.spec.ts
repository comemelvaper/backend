import { Test, TestingModule } from '@nestjs/testing';
import {
  Logger,
  UnauthorizedException,
  BadRequestException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import type { RegisterDto } from './dto/register.dto';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SessionStoreService } from '../../common/session-store/session-store.service';
import { AuthRateLimitService } from './services/auth-rate-limit.service';
import { Auth2FAService } from './services/auth-2fa.service';

interface MockAuthClient {
  signInWithPassword: jest.Mock;
  signUp: jest.Mock;
  getUser: jest.Mock;
  resetPasswordForEmail: jest.Mock;
}

interface MockAdminAuth {
  createUser: jest.Mock;
  generateLink: jest.Mock;
  getUserById: jest.Mock;
  updateUserById: jest.Mock;
}

interface MockSupabaseClient {
  auth: MockAuthClient;
  from: jest.Mock;
}

interface MockAdminClient {
  auth: { admin: MockAdminAuth };
  from: jest.Mock;
}

describe('AuthService', () => {
  let service: AuthService;
  let module: TestingModule;
  let mockClient: MockSupabaseClient;
  let mockAdminClient: MockAdminClient;
  let mockNotifications: Record<string, jest.Mock>;
  let mockSessionStore: Record<string, jest.Mock>;
  let mockRateLimit: Record<string, jest.Mock>;
  let mockTwoFactor: Record<string, jest.Mock>;

  beforeEach(async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    mockClient = {
      auth: {
        signInWithPassword: jest.fn().mockResolvedValue({ data: {}, error: null }),
        signUp: jest.fn().mockResolvedValue({ data: {}, error: null }),
        getUser: jest.fn().mockResolvedValue({ data: {}, error: null }),
        resetPasswordForEmail: jest.fn().mockResolvedValue({ error: null }),
      },
      from: jest.fn().mockReturnValue({
        insert: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
        single: jest.fn().mockResolvedValue({ data: null, error: null }),
        update: jest.fn().mockReturnThis(),
      }),
    };

    mockAdminClient = {
      auth: {
        admin: {
          createUser: jest.fn().mockResolvedValue({ data: {}, error: null }),
          generateLink: jest.fn().mockResolvedValue({ data: {}, error: null }),
          getUserById: jest.fn().mockResolvedValue({ data: {}, error: null }),
          updateUserById: jest.fn().mockResolvedValue({ data: {}, error: null }),
        },
      },
      from: jest.fn().mockReturnValue({
        insert: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
        single: jest.fn().mockResolvedValue({ data: null, error: null }),
        update: jest.fn().mockReturnThis(),
        delete: jest.fn().mockReturnThis(),
      }),
    };

    mockNotifications = {
      sendVerificationEmail: jest.fn().mockResolvedValue(undefined),
      sendAdminNotification: jest.fn().mockResolvedValue(undefined),
    };

    mockSessionStore = {
      get: jest.fn(),
      set: jest.fn(),
      delete: jest.fn(),
    };

    // Stateful rate limit mock: records failures per email, throws HttpException once
    // the threshold is reached — matches real AuthRateLimitService contract.
    const attempts = new Map<string, number>();
    const MAX_ATTEMPTS = 3;
    mockRateLimit = {
      checkLoginAttempts: jest.fn(async (email: string) => {
        const count = attempts.get(email) ?? 0;
        if (count >= MAX_ATTEMPTS) {
          throw new HttpException('Cuenta bloqueada temporalmente', HttpStatus.TOO_MANY_REQUESTS);
        }
      }),
      recordFailedAttempt: jest.fn(async (email: string) => {
        attempts.set(email, (attempts.get(email) ?? 0) + 1);
      }),
      clearLoginAttempts: jest.fn(async (email: string) => {
        attempts.delete(email);
      }),
      recordLoginAttemptToDb: jest.fn().mockResolvedValue(undefined),
    };

    mockTwoFactor = {
      generateSecret: jest.fn().mockResolvedValue({
        secret: 'mock-secret',
        qrCodeUrl: 'data:image/png;base64,mock',
        otpauthUrl: 'otpauth://mock',
      }),
      enable: jest.fn().mockResolvedValue({ backupCodes: [], message: '2FA activado' }),
      verify: jest.fn().mockResolvedValue({
        userId: 'user-1',
        accessToken: 'real-token',
        profile: { id: 'user-1' },
      }),
      disable: jest.fn().mockResolvedValue({ message: '2FA desactivado' }),
      createTempToken: jest.fn().mockResolvedValue('mock-temp-token'),
    };

    module = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: SupabaseService,
          useValue: {
            getClient: jest.fn().mockReturnValue(mockClient),
            getAdminClient: jest.fn().mockReturnValue(mockAdminClient),
          },
        },
        { provide: NotificationsService, useValue: mockNotifications },
        { provide: SessionStoreService, useValue: mockSessionStore },
        { provide: AuthRateLimitService, useValue: mockRateLimit },
        { provide: Auth2FAService, useValue: mockTwoFactor },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  afterEach(async () => {
    await module.close();
  });

  it('deberia estar definido', () => {
    expect(service).toBeDefined();
  });

  // ─── signIn ──────────────────────────────────────────────────────────────

  describe('signIn()', () => {
    it('deberia lanzar UnauthorizedException cuando el email no existe', async () => {
      // Profile lookup returns null (no user with this email)
      mockAdminClient.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      await expect(service.signIn('nonexistent@test.com', 'pass')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('deberia lanzar UnauthorizedException con password incorrecto', async () => {
      // Profile exists
      mockAdminClient.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: { id: 'user-1' },
              error: null,
            }),
          }),
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      // Password check fails
      mockClient.auth.signInWithPassword.mockResolvedValue({
        data: { user: null, session: null },
        error: { message: 'Invalid login credentials' },
      });

      await expect(service.signIn('valid@test.com', 'wrong-password')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('deberia lanzar UnauthorizedException cuando email no esta confirmado', async () => {
      mockAdminClient.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: { id: 'user-1' },
              error: null,
            }),
          }),
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      mockClient.auth.signInWithPassword.mockResolvedValue({
        data: { user: null, session: null },
        error: { message: 'Email not confirmed' },
      });

      await expect(service.signIn('unconfirmed@test.com', 'pass')).rejects.toThrow(
        'Verificá tu email',
      );
    });

    it('deberia devolver sesion completa para login exitoso sin 2FA', async () => {
      const mockProfile = {
        id: 'user-1',
        full_name: 'Juan',
        email: 'juan@test.com',
        role: 'user',
        two_factor_enabled: false,
        totp_secret: null,
        backup_codes: null,
      };

      // Profile lookup
      mockAdminClient.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: { id: 'user-1' },
              error: null,
            }),
          }),
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      // Auth success
      mockClient.auth.signInWithPassword.mockResolvedValue({
        data: {
          user: {
            id: 'user-1',
            email: 'juan@test.com',
            email_confirmed_at: 'now',
          },
          session: { access_token: 'token-123', expires_at: 999999 },
        },
        error: null,
      });

      // getUserProfile
      mockAdminClient.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: mockProfile, error: null }),
          }),
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      const result = await service.signIn('juan@test.com', 'correct-pass');

      expect(result.user.id).toBe('user-1');
      expect(result.session.access_token).toBe('token-123');
      expect(result.requires_2fa).toBeUndefined();
    });

    it('deberia devolver temp_token cuando 2FA esta habilitado', async () => {
      const mockProfile = {
        id: 'user-1',
        full_name: 'Juan',
        email: 'juan@test.com',
        role: 'user',
        two_factor_enabled: true,
        totp_secret: 'secret123',
        backup_codes: [],
      };

      mockAdminClient.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: { id: 'user-1' },
              error: null,
            }),
          }),
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      mockClient.auth.signInWithPassword.mockResolvedValue({
        data: {
          user: { id: 'user-1', email: 'juan@test.com' },
          session: { access_token: 'real-token' },
        },
        error: null,
      });

      mockAdminClient.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: mockProfile, error: null }),
          }),
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      const result = await service.signIn('juan@test.com', 'correct-pass');

      expect(result.requires_2fa).toBe(true);
      expect(result.temp_token).toBeDefined();
      expect(result.session.access_token).toBe(''); // real token NOT exposed
    });

    it('deberia bloquear tras exceder intentos maximos', async () => {
      mockAdminClient.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: null,
              error: null,
            }),
          }),
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      // Exhaust attempts (MAX_LOGIN_ATTEMPTS = 3)
      for (let i = 0; i < 3; i++) {
        await expect(service.signIn('locked@test.com', 'wrong')).rejects.toThrow(
          UnauthorizedException,
        );
      }

      // 4th attempt should be rate-limited
      await expect(service.signIn('locked@test.com', 'wrong')).rejects.toThrow(HttpException);
    });
  });

  // ─── signUp ──────────────────────────────────────────────────────────────

  describe('signUp()', () => {
    it('deberia registrar un usuario correctamente', async () => {
      mockAdminClient.auth.admin.createUser.mockResolvedValue({
        data: {
          user: { id: 'new-user-1', email: 'new@test.com' },
        },
        error: null,
      });

      mockAdminClient.auth.admin.generateLink.mockResolvedValue({
        data: {
          properties: { action_link: 'https://test.com/verify?token=abc' },
        },
        error: null,
      });

      const result = await service.signUp({
        email: 'new@test.com',
        password: 'SecurePass123!',
        fullName: 'Nuevo User',
        phone: '+34666777888',
      } as unknown as RegisterDto);

      expect(result.user.id).toBe('new-user-1');
      expect(result.message).toContain('Cuenta creada');
      expect(mockNotifications.sendVerificationEmail).toHaveBeenCalled();
    });

    it('deberia lanzar BadRequestException cuando el email ya existe', async () => {
      mockAdminClient.auth.admin.createUser.mockResolvedValue({
        data: { user: null },
        error: { message: 'User already been registered' },
      });

      await expect(
        service.signUp({
          email: 'existing@test.com',
          password: 'pass',
          fullName: 'Test',
        } as unknown as RegisterDto),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ─── validateSession ─────────────────────────────────────────────────────

  describe('validateSession()', () => {
    it('deberia validar un token y devolver perfil', async () => {
      mockClient.auth.getUser.mockResolvedValue({
        data: {
          user: {
            id: 'user-1',
            email: 'test@test.com',
            email_confirmed_at: '2024-01-01',
          },
        },
        error: null,
      });

      const mockProfile = {
        id: 'user-1',
        full_name: 'Test',
        email: 'test@test.com',
        role: 'user',
        two_factor_enabled: false,
      };

      mockAdminClient.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: mockProfile, error: null }),
          }),
        }),
      });

      const result = await service.validateSession('valid-token');

      expect(result.id).toBe('user-1');
      expect(result.email_confirmed).toBe(true);
      expect(result.profile.full_name).toBe('Test');
    });

    it('deberia lanzar UnauthorizedException con token expirado', async () => {
      mockClient.auth.getUser.mockResolvedValue({
        data: { user: null },
        error: { message: 'Token expired' },
      });

      await expect(service.validateSession('expired-token')).rejects.toThrow(UnauthorizedException);
    });
  });

  // ─── forgotPassword ──────────────────────────────────────────────────────

  describe('forgotPassword()', () => {
    it('deberia devolver mensaje generico siempre (anti-enumeration)', async () => {
      mockClient.auth.resetPasswordForEmail.mockResolvedValue({ error: null });

      const result = await service.forgotPassword('any@test.com');

      expect(result.message).toContain('Si el email está registrado');
    });

    it('deberia devolver el mismo mensaje aun cuando Supabase falla', async () => {
      mockClient.auth.resetPasswordForEmail.mockResolvedValue({
        error: { message: 'Error' },
      });

      const result = await service.forgotPassword('invalid@test.com');

      expect(result.message).toContain('Si el email está registrado');
    });
  });

  // ─── getUserProfile ───────────────────────────────────────────────────────

  describe('getUserProfile()', () => {
    it('deberia devolver el perfil del usuario', async () => {
      const mockProfile = {
        id: 'user-1',
        full_name: 'Juan',
        email: 'juan@test.com',
        role: 'user',
        two_factor_enabled: false,
        totp_secret: null,
        backup_codes: null,
      };

      mockAdminClient.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: mockProfile, error: null }),
          }),
        }),
      });

      const result = await service.getUserProfile('user-1');

      expect(result.id).toBe('user-1');
      expect(result.full_name).toBe('Juan');
    });

    it('deberia lanzar UnauthorizedException cuando el perfil no existe', async () => {
      mockAdminClient.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
      });

      await expect(service.getUserProfile('user-no-profile')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  // ─── setSessionCookie / clearSessionCookie ────────────────────────────────

  describe('setSessionCookie()', () => {
    it('deberia configurar la cookie con opciones correctas', () => {
      const mockRes = { cookie: jest.fn() } as unknown as import('express').Response;
      service.setSessionCookie(mockRes, 'token-123');

      expect(mockRes.cookie).toHaveBeenCalledWith(
        'marta_session',
        'token-123',
        expect.objectContaining({
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
        }),
      );
    });

    it('deberia limpiar la cookie correctamente', () => {
      const mockRes = { clearCookie: jest.fn() } as unknown as import('express').Response;
      service.clearSessionCookie(mockRes);

      expect(mockRes.clearCookie).toHaveBeenCalledWith(
        'marta_session',
        expect.objectContaining({ httpOnly: true }),
      );
    });
  });

  // ─── enable2FA ────────────────────────────────────────────────────────────

  describe('enable2FA()', () => {
    it('deberia lanzar BadRequestException con token TOTP invalido', async () => {
      // TOTP verification is delegated to Auth2FAService; simulate invalid token.
      mockTwoFactor.enable.mockRejectedValueOnce(new BadRequestException('Código 2FA inválido'));

      await expect(
        service.enable2FA('user-1', '000000', 'invalid-secret-for-test'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ─── verify2FA ────────────────────────────────────────────────────────────

  describe('verify2FA()', () => {
    it('deberia lanzar UnauthorizedException cuando el temp token no existe', async () => {
      mockSessionStore.get.mockResolvedValueOnce(null);
      // verify() is delegated to Auth2FAService — simulate expired/unknown temp token.
      mockTwoFactor.verify.mockRejectedValueOnce(
        new UnauthorizedException('Token temporal inválido o expirado'),
      );

      await expect(service.verify2FA('expired-temp-token', '123456')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('deberia lanzar UnauthorizedException con codigo TOTP incorrecto', async () => {
      const mockProfile = {
        id: 'user-1',
        full_name: 'Juan',
        email: 'juan@test.com',
        role: 'user',
        two_factor_enabled: true,
        totp_secret: 'VALID_SECRET_123',
        backup_codes: [],
      };

      mockSessionStore.get.mockResolvedValueOnce({
        userId: 'user-1',
        accessToken: 'access-token-123',
      });

      mockAdminClient.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: mockProfile, error: null }),
          }),
        }),
      });

      // Auth2FAService.verify() throws on invalid TOTP — simulate that.
      mockTwoFactor.verify.mockRejectedValueOnce(new UnauthorizedException('Código 2FA inválido'));

      await expect(service.verify2FA('valid-temp-token', '000000')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  // ─── disable2FA ───────────────────────────────────────────────────────────

  describe('disable2FA()', () => {
    it('deberia lanzar BadRequestException cuando 2FA no esta habilitado', async () => {
      mockAdminClient.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: {
                id: 'user-1',
                full_name: 'Juan',
                email: 'juan@test.com',
                role: 'user',
                two_factor_enabled: false,
                totp_secret: null,
                backup_codes: null,
              },
              error: null,
            }),
          }),
        }),
      });

      // Auth2FAService.disable() validates 2FA is enabled; throws when it is not.
      mockTwoFactor.disable.mockRejectedValueOnce(
        new BadRequestException('2FA no está habilitado'),
      );

      await expect(service.disable2FA('user-1', '123456')).rejects.toThrow(BadRequestException);
    });
  });

  // ─── getOAuthUrl ──────────────────────────────────────────────────────────

  describe('getOAuthUrl()', () => {
    it('deberia lanzar InternalServerErrorException cuando Supabase falla', async () => {
      mockClient.auth = {
        ...mockClient.auth,
        signInWithOAuth: jest.fn().mockResolvedValue({
          data: null,
          error: { message: 'OAuth error' },
        }),
      } as unknown as typeof mockClient.auth;

      await expect(service.getOAuthUrl('google')).rejects.toThrow();
    });
  });

  // ─── refreshSession ───────────────────────────────────────────────────────

  describe('refreshSession()', () => {
    it('deberia lanzar UnauthorizedException cuando la sesion no puede ser refrescada', async () => {
      mockClient.auth = {
        ...mockClient.auth,
        refreshSession: jest
          .fn()
          .mockResolvedValue({ data: { session: null }, error: { message: 'Expired' } }),
        getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: null }),
      } as unknown as typeof mockClient.auth;

      await expect(service.refreshSession('old-token')).rejects.toThrow(UnauthorizedException);
    });

    it('deberia devolver nuevo token cuando la sesion es valida', async () => {
      mockClient.auth = {
        ...mockClient.auth,
        refreshSession: jest.fn().mockResolvedValue({
          data: { session: { access_token: 'new-token-456' } },
          error: null,
        }),
      } as unknown as typeof mockClient.auth;

      const result = await service.refreshSession('old-token');

      expect(result.access_token).toBe('new-token-456');
    });
  });
});
