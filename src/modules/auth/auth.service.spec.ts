import { Test, TestingModule } from '@nestjs/testing';
import { Logger, UnauthorizedException, BadRequestException, HttpException } from '@nestjs/common';
import { AuthService } from './auth.service';
import type { RegisterDto } from './dto/register.dto';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SessionStoreService } from '../../common/session-store/session-store.service';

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
            maybeSingle: jest
              .fn()
              .mockResolvedValue({ data: null, error: null }),
          }),
        }),
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      await expect(
        service.signIn('nonexistent@test.com', 'pass'),
      ).rejects.toThrow(UnauthorizedException);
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

      await expect(
        service.signIn('valid@test.com', 'wrong-password'),
      ).rejects.toThrow(UnauthorizedException);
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

      await expect(
        service.signIn('unconfirmed@test.com', 'pass'),
      ).rejects.toThrow('Verificá tu email');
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
            maybeSingle: jest
              .fn()
              .mockResolvedValue({ data: mockProfile, error: null }),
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
            maybeSingle: jest
              .fn()
              .mockResolvedValue({ data: mockProfile, error: null }),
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
        await expect(
          service.signIn('locked@test.com', 'wrong'),
        ).rejects.toThrow(UnauthorizedException);
      }

      // 4th attempt should be rate-limited
      await expect(service.signIn('locked@test.com', 'wrong')).rejects.toThrow(
        HttpException,
      );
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
            maybeSingle: jest
              .fn()
              .mockResolvedValue({ data: mockProfile, error: null }),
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

      await expect(service.validateSession('expired-token')).rejects.toThrow(
        UnauthorizedException,
      );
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
});
