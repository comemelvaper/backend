import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SessionStoreService } from '../../common/session-store/session-store.service';
import { AuthRateLimitService } from './services/auth-rate-limit.service';
import { Auth2FAService } from './services/auth-2fa.service';
import {
  UnauthorizedException,
  InternalServerErrorException,
  BadRequestException,
} from '@nestjs/common';

describe('AuthService', () => {
  let service: AuthService;
  let supabaseService: any;
  let notificationsService: any;
  let rateLimit: any;
  let twoFactor: any;

  beforeEach(async () => {
    supabaseService = {
      getClient: jest.fn(),
      getAdminClient: jest.fn(),
    };
    notificationsService = {
      sendVerificationEmail: jest.fn().mockResolvedValue(null),
    };
    rateLimit = {
      checkLoginAttempts: jest.fn(),
      recordFailedAttempt: jest.fn(),
      recordLoginAttemptToDb: jest.fn().mockResolvedValue(null),
      clearLoginAttempts: jest.fn(),
    };
    twoFactor = {
      createTempToken: jest.fn(),
      generateSecret: jest.fn(),
      enable: jest.fn(),
      verify: jest.fn(),
      disable: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: SupabaseService, useValue: supabaseService },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: SessionStoreService, useValue: {} },
        { provide: AuthRateLimitService, useValue: rateLimit },
        { provide: Auth2FAService, useValue: twoFactor },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('signUp', () => {
    it('should register a new user successfully', async () => {
      const adminClient = {
        auth: {
          admin: {
            createUser: jest
              .fn()
              .mockResolvedValue({ data: { user: { id: 'u1', email: 't@t.com' } }, error: null }),
            generateLink: jest.fn().mockResolvedValue({
              data: { properties: { action_link: 'http://link' } },
              error: null,
            }),
          },
        },
        from: jest.fn().mockReturnValue({
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: null }),
          }),
        }),
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      const dto = {
        email: 't@t.com',
        password: 'pass',
        fullName: 'Test',
        design_preferences: { color: 'red' },
      };
      const result = await service.signUp(dto as any);

      expect(result.user.id).toBe('u1');
      expect(notificationsService.sendVerificationEmail).toHaveBeenCalledWith(
        't@t.com',
        'Test',
        'http://link',
      );
    });

    it('should log warning if profile update fails in signUp', async () => {
      const adminClient = {
        auth: {
          admin: {
            createUser: jest
              .fn()
              .mockResolvedValue({ data: { user: { id: 'u1', email: 't@t.com' } }, error: null }),
            generateLink: jest.fn().mockResolvedValue({
              data: { properties: { action_link: 'http://link' } },
              error: null,
            }),
          },
        },
        from: jest.fn().mockReturnValue({
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: { message: 'Fail' } }),
          }),
        }),
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      const dto = {
        email: 't@t.com',
        password: 'pass',
        fullName: 'Test',
        design_preferences: { color: 'red' },
      };
      const result = await service.signUp(dto as any);
      expect(result.user.id).toBe('u1');
    });

    it('should throw error if userData.user is missing in signUp', async () => {
      const adminClient = {
        auth: {
          admin: {
            createUser: jest.fn().mockResolvedValue({ data: { user: null }, error: null }),
          },
        },
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      await expect(service.signUp({ email: 't@t.com' } as any)).rejects.toThrow(
        InternalServerErrorException,
      );
    });

    it('should catch and log error if sendVerificationEmail fails in signUp', async () => {
      const adminClient = {
        auth: {
          admin: {
            createUser: jest.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }),
            generateLink: jest.fn().mockResolvedValue({
              data: { properties: { action_link: 'http://link' } },
              error: null,
            }),
          },
        },
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);
      notificationsService.sendVerificationEmail.mockRejectedValue(new Error('SMTP Fail'));

      const dto = { email: 't@t.com', password: 'pass', fullName: 'Test' };
      const result = await service.signUp(dto as any);
      expect(result.user.id).toBe('u1');
    });

    it('should throw error if createUser fails', async () => {
      const adminClient = {
        auth: {
          admin: {
            createUser: jest
              .fn()
              .mockResolvedValue({ data: { user: null }, error: { message: 'Fail' } }),
          },
        },
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      await expect(service.signUp({ email: 't@t.com' } as any)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw error if generateLink fails', async () => {
      const adminClient = {
        auth: {
          admin: {
            createUser: jest.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }),
            generateLink: jest
              .fn()
              .mockResolvedValue({ data: {}, error: { message: 'Link Fail' } }),
          },
        },
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      await expect(service.signUp({ email: 't@t.com' } as any)).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('signIn', () => {
    it('should login successfully without 2FA', async () => {
      const client = {
        auth: {
          signInWithPassword: jest.fn().mockResolvedValue({
            data: { user: { id: 'u1', email: 't@t.com' }, session: { access_token: 'tk' } },
            error: null,
          }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);
      jest
        .spyOn(service, 'getUserProfile')
        .mockResolvedValue({ id: 'u1', two_factor_enabled: false } as any);

      const result = await service.signIn('t@t.com', 'pass');
      expect(result.session.access_token).toBe('tk');
      expect(rateLimit.clearLoginAttempts).toHaveBeenCalled();
    });

    it('should return temp token if 2FA is enabled', async () => {
      const client = {
        auth: {
          signInWithPassword: jest.fn().mockResolvedValue({
            data: { user: { id: 'u1', email: 't@t.com' }, session: { access_token: 'tk' } },
            error: null,
          }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);
      jest
        .spyOn(service, 'getUserProfile')
        .mockResolvedValue({ id: 'u1', two_factor_enabled: true } as any);
      twoFactor.createTempToken.mockResolvedValue('temp-tk');

      const result = await service.signIn('t@t.com', 'pass');
      expect(result.requires_2fa).toBe(true);
      expect(result.temp_token).toBe('temp-tk');
    });

    it('should throw UnauthorizedException on wrong credentials', async () => {
      const client = {
        auth: {
          signInWithPassword: jest
            .fn()
            .mockResolvedValue({ data: {}, error: { message: 'Invalid' } }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);

      await expect(service.signIn('t@t.com', 'wrong')).rejects.toThrow(UnauthorizedException);
      expect(rateLimit.recordFailedAttempt).toHaveBeenCalled();
    });

    it('should throw UnauthorizedException if signInWithPassword returns no session', async () => {
      const client = {
        auth: {
          signInWithPassword: jest.fn().mockResolvedValue({
            data: { user: { id: 'u1' }, session: null },
            error: null,
          }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);

      await expect(service.signIn('t@t.com', 'pass')).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('validateSession', () => {
    it('should validate session successfully', async () => {
      const client = {
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: { id: 'u1', email: 't@t.com', email_confirmed_at: 'now' } },
            error: null,
          }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);
      jest.spyOn(service, 'getUserProfile').mockResolvedValue({ id: 'u1' } as any);

      const res = await service.validateSession('tk');
      expect(res.id).toBe('u1');
      expect(res.email_confirmed).toBe(true);
    });

    it('should throw if getUser fails in validateSession', async () => {
      const client = {
        auth: {
          getUser: jest
            .fn()
            .mockResolvedValue({ data: { user: null }, error: { message: 'Fail' } }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);

      await expect(service.validateSession('tk')).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('getOAuthUrl', () => {
    it('should get OAuth URL', async () => {
      const client = {
        auth: {
          signInWithOAuth: jest
            .fn()
            .mockResolvedValue({ data: { url: 'http://auth' }, error: null }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);
      const url = await service.getOAuthUrl('google');
      expect(url).toBe('http://auth');
    });

    it('should throw if signInWithOAuth fails', async () => {
      const client = {
        auth: {
          signInWithOAuth: jest.fn().mockResolvedValue({ data: null, error: { message: 'Fail' } }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);

      await expect(service.getOAuthUrl('google')).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('socialSignIn', () => {
    it('should throw if getUser fails in socialSignIn', async () => {
      const client = {
        auth: {
          getUser: jest
            .fn()
            .mockResolvedValue({ data: { user: null }, error: { message: 'Fail' } }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);

      await expect(service.socialSignIn('tk')).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('Password Management', () => {
    it('should return profile if found', async () => {
      const adminClient = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: { id: 'u1' }, error: null }),
            }),
          }),
        }),
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      const profile = await service.getUserProfile('u1');
      expect(profile.id).toBe('u1');
    });

    it('should throw UnauthorizedException if profile not found', async () => {
      const adminClient = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        }),
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      await expect(service.getUserProfile('u1')).rejects.toThrow(UnauthorizedException);
    });

    it('should throw InternalServerErrorException on DB error', async () => {
      const adminClient = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest
                .fn()
                .mockResolvedValue({ data: null, error: { message: 'DB Error' } }),
            }),
          }),
        }),
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      await expect(service.getUserProfile('u1')).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('resendVerification', () => {
    it('should resend verification email successfully', async () => {
      const adminClient = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest
                .fn()
                .mockResolvedValue({ data: { full_name: 'Name' }, error: null }),
            }),
          }),
        }),
        auth: {
          admin: {
            generateLink: jest.fn().mockResolvedValue({
              data: { properties: { action_link: 'http://link' } },
              error: null,
            }),
          },
        },
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      const res = await service.resendVerification('t@t.com');
      expect(res.message).toContain('se reenviará');
      expect(notificationsService.sendVerificationEmail).toHaveBeenCalledWith(
        't@t.com',
        'Name',
        'http://link',
      );
    });

    it('should handle link generation failure in resendVerification', async () => {
      const adminClient = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest
                .fn()
                .mockResolvedValue({ data: { full_name: 'Name' }, error: null }),
            }),
          }),
        }),
        auth: {
          admin: {
            generateLink: jest
              .fn()
              .mockResolvedValue({ data: {}, error: { message: 'Link Fail' } }),
          },
        },
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      const res = await service.resendVerification('t@t.com');
      expect(res.message).toContain('se reenviará'); // Generic success message
    });

    it('should handle notification failure in resendVerification', async () => {
      const adminClient = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest
                .fn()
                .mockResolvedValue({ data: { full_name: 'Name' }, error: null }),
            }),
          }),
        }),
        auth: {
          admin: {
            generateLink: jest.fn().mockResolvedValue({
              data: { properties: { action_link: 'http://link' } },
              error: null,
            }),
          },
        },
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);
      notificationsService.sendVerificationEmail.mockRejectedValue(new Error('Email service down'));

      const res = await service.resendVerification('t@t.com');
      expect(res.message).toContain('se reenviará');
    });
  });

  describe('Social Auth', () => {
    it('should exchange code for session', async () => {
      const client = {
        auth: {
          exchangeCodeForSession: jest.fn().mockResolvedValue({
            data: { session: { access_token: 'tk' }, user: { id: 'u1' } },
            error: null,
          }),
          getUser: jest
            .fn()
            .mockResolvedValue({ data: { user: { id: 'u1', email: 't@t.com' } }, error: null }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);

      const adminClient = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: { id: 'u1' }, error: null }),
            }),
          }),
        }),
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      jest.spyOn(service, 'getUserProfile').mockResolvedValue({ id: 'u1' } as any);

      const result = await service.exchangeCodeForSession('code');
      expect(result.session.access_token).toBe('tk');
    });

    it('should create fallback profile if social login user has none', async () => {
      const client = {
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: { id: 'u1', email: 't@t.com', user_metadata: { name: 'Social' } } },
            error: null,
          }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);

      const adminClient = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }), // No profile
            }),
          }),
          insert: jest.fn().mockReturnValue(Promise.resolve({ error: null })),
        }),
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);
      jest
        .spyOn(service, 'getUserProfile')
        .mockResolvedValue({ id: 'u1', full_name: 'Social' } as any);

      await service.socialSignIn('tk');
      expect(adminClient.from).toHaveBeenCalledWith('profiles');
      expect(adminClient.from().insert).toHaveBeenCalledWith(
        expect.objectContaining({ full_name: 'Social' }),
      );
    });

    it('should throw if fallback profile creation fails in socialSignIn', async () => {
      const client = {
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'u1', email: 't@t.com' } } }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);

      const adminClient = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest
              .fn()
              .mockReturnValue({ maybeSingle: jest.fn().mockResolvedValue({ data: null }) }),
          }),
          insert: jest.fn().mockReturnValue(Promise.resolve({ error: { message: 'Insert Fail' } })),
        }),
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      await expect(service.socialSignIn('tk')).rejects.toThrow(InternalServerErrorException);
    });

    it('should call signUp when calling register', async () => {
      const spy = jest.spyOn(service, 'signUp').mockResolvedValue({ user: { id: 'u1' } } as any);
      await service.register({ email: 't@t.com' } as any);
      expect(spy).toHaveBeenCalled();
    });

    it('should throw if exchangeCodeForSession fails', async () => {
      const client = {
        auth: {
          exchangeCodeForSession: jest
            .fn()
            .mockResolvedValue({ data: {}, error: { message: 'Fail' } }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);
      await expect(service.exchangeCodeForSession('code')).rejects.toThrow(UnauthorizedException);
    });

    it('should get OAuth URL', async () => {
      const client = {
        auth: {
          signInWithOAuth: jest
            .fn()
            .mockResolvedValue({ data: { url: 'http://auth' }, error: null }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);
      const url = await service.getOAuthUrl('google');
      expect(url).toBe('http://auth');
    });
  });

  describe('Password Management', () => {
    it('should reset password with token', async () => {
      const client = {
        auth: {
          verifyOtp: jest.fn().mockResolvedValue({ error: null }),
          updateUser: jest.fn().mockResolvedValue({ error: null }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);
      const res = await service.resetPassword('token', 'newPass');
      expect(res.message).toContain('exitosamente');
    });

    it('should change password', async () => {
      const adminClient = {
        auth: {
          admin: {
            getUserById: jest.fn().mockResolvedValue({ data: { user: { email: 't@t.com' } } }),
            updateUserById: jest.fn().mockResolvedValue({ error: null }),
          },
        },
      };
      const client = { auth: { signInWithPassword: jest.fn().mockResolvedValue({ error: null }) } };
      supabaseService.getAdminClient.mockReturnValue(adminClient);
      supabaseService.getClient.mockReturnValue(client);

      const res = await service.changePassword('u1', 'old', 'new');
      expect(res.message).toContain('correctamente');
    });

    it('should throw if user email not found in changePassword', async () => {
      const adminClient = {
        auth: { admin: { getUserById: jest.fn().mockResolvedValue({ data: { user: null } }) } },
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);
      await expect(service.changePassword('u1', 'old', 'new')).rejects.toThrow(
        InternalServerErrorException,
      );
    });

    it('should throw if current password is wrong', async () => {
      const adminClient = {
        auth: {
          admin: {
            getUserById: jest.fn().mockResolvedValue({ data: { user: { email: 't@t.com' } } }),
          },
        },
      };
      const client = {
        auth: {
          signInWithPassword: jest.fn().mockResolvedValue({ error: { message: 'Invalid' } }),
        },
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);
      supabaseService.getClient.mockReturnValue(client);

      await expect(service.changePassword('u1', 'wrong', 'new')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw if updateUserById fails in changePassword', async () => {
      const adminClient = {
        auth: {
          admin: {
            getUserById: jest.fn().mockResolvedValue({ data: { user: { email: 't@t.com' } } }),
            updateUserById: jest.fn().mockResolvedValue({ error: { message: 'Update Fail' } }),
          },
        },
      };
      const client = { auth: { signInWithPassword: jest.fn().mockResolvedValue({ error: null }) } };
      supabaseService.getAdminClient.mockReturnValue(adminClient);
      supabaseService.getClient.mockReturnValue(client);

      await expect(service.changePassword('u1', 'old', 'new')).rejects.toThrow(
        InternalServerErrorException,
      );
    });

    it('should handle forgotPassword', async () => {
      const client = {
        auth: { resetPasswordForEmail: jest.fn().mockResolvedValue({ error: null }) },
      };
      supabaseService.getClient.mockReturnValue(client);
      const res = await service.forgotPassword('t@t.com');
      expect(res.message).toBeDefined();
    });

    it('should throw if resetPassword OTP verification fails', async () => {
      const client = {
        auth: {
          verifyOtp: jest.fn().mockResolvedValue({ error: { message: 'Invalid' } }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);
      await expect(service.resetPassword('token', 'pass')).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('Session Cookies', () => {
    it('should set and clear session cookie', () => {
      const res = { cookie: jest.fn(), clearCookie: jest.fn() } as any;
      service.setSessionCookie(res, 'tk');
      expect(res.cookie).toHaveBeenCalledWith('marta_session', 'tk', expect.any(Object));

      service.clearSessionCookie(res);
      expect(res.clearCookie).toHaveBeenCalledWith('marta_session', expect.any(Object));
    });
  });

  describe('2FA Flows', () => {
    it('should verify 2FA code and trigger profile callback', async () => {
      // Mock verify to call the provided callback (3rd argument)
      twoFactor.verify.mockImplementation(async (tt, t, cb) => {
        const p = await cb('u1');
        return { userId: 'u1', accessToken: 'tk', profile: p };
      });
      jest.spyOn(service, 'getUserProfile').mockResolvedValue({ id: 'u1' } as any);

      const client = {
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'u1', email: 't@t.com' } } }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);

      const result = await service.verify2FA('temp', '123456');
      expect(result.user.email).toBe('t@t.com');
      expect(service.getUserProfile).toHaveBeenCalledWith('u1');
    });

    it('should disable 2FA', async () => {
      jest.spyOn(service, 'getUserProfile').mockResolvedValue({ id: 'u1' } as any);
      twoFactor.disable.mockResolvedValue({ message: '2FA disabled' });
      const res = await service.disable2FA('u1', '123456');
      expect(res.message).toBe('2FA disabled');
    });

    it('should generate 2FA secret', async () => {
      twoFactor.generateSecret.mockResolvedValue({ secret: 'S1' });
      const res = await service.generate2FASecret('u1');
      expect(res.secret).toBe('S1');
    });

    it('should enable 2FA', async () => {
      twoFactor.enable.mockResolvedValue({ message: 'Enabled' });
      const res = await service.enable2FA('u1', '123456', 'S1');
      expect(res.message).toBe('Enabled');
    });
  });

  describe('refreshSession', () => {
    it('should refresh session successfully', async () => {
      const client = {
        auth: {
          refreshSession: jest
            .fn()
            .mockResolvedValue({ data: { session: { access_token: 'new' } }, error: null }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);
      const res = await service.refreshSession('old');
      expect(res.access_token).toBe('new');
    });

    it('should fallback to getUser if refreshSession fails and handle secondary failure', async () => {
      const client = {
        auth: {
          refreshSession: jest.fn().mockResolvedValue({ data: {}, error: { message: 'Fail' } }),
          getUser: jest.fn().mockResolvedValue({ data: { user: null } }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);
      await expect(service.refreshSession('old')).rejects.toThrow('Tu sesión expiró');
    });

    it('should throw if refreshSession and getUser both fail', async () => {
      const client = {
        auth: {
          refreshSession: jest.fn().mockResolvedValue({ data: {}, error: { message: 'Fail' } }),
          getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'u1' } } }),
        },
      };
      supabaseService.getClient.mockReturnValue(client);
      await expect(service.refreshSession('old')).rejects.toThrow('No se pudo refrescar');
    });
  });
});
