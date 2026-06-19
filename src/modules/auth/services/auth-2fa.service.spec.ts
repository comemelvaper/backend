import { Test, TestingModule } from '@nestjs/testing';
import { Auth2FAService } from './auth-2fa.service';
import { SupabaseService } from '../../../common/supabase/supabase.service';
import { SessionStoreService } from '../../../common/session-store/session-store.service';
import {
  BadRequestException,
  UnauthorizedException,
  InternalServerErrorException,
} from '@nestjs/common';
import * as QRCode from 'qrcode';
import { verifySync } from 'otplib';
import * as crypto from 'node:crypto';

// Mock otplib to avoid real crypto in tests
jest.mock('otplib', () => ({
  generateSecret: jest.fn().mockReturnValue('SECRET'),
  generateURI: jest.fn().mockReturnValue('otpauth://test'),
  verifySync: jest.fn().mockReturnValue({ valid: true }),
}));

jest.mock('qrcode', () => ({
  toDataURL: jest.fn().mockResolvedValue('data:image/png;base64,test'),
}));

describe('Auth2FAService', () => {
  let service: Auth2FAService;
  let supabaseService: any;
  let sessionStore: any;

  beforeEach(async () => {
    supabaseService = {
      getAdminClient: jest.fn(),
    };
    sessionStore = {
      get: jest.fn(),
      set: jest.fn(),
      delete: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        Auth2FAService,
        { provide: SupabaseService, useValue: supabaseService },
        { provide: SessionStoreService, useValue: sessionStore },
      ],
    }).compile();

    service = module.get<Auth2FAService>(Auth2FAService);
  });

  describe('generateSecret', () => {
    it('should generate a secret and QR code', async () => {
      const adminClient = {
        auth: {
          admin: {
            getUserById: jest.fn().mockResolvedValue({ data: { user: { email: 't@t.com' } } }),
          },
        },
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      const result = await service.generateSecret('u1');
      expect(result.secret).toBe('SECRET');
      expect(result.qrCodeUrl).toBe('data:image/png;base64,test');
    });
  });

  describe('enable', () => {
    it('should enable 2FA successfully', async () => {
      const adminClient = {
        from: jest.fn().mockReturnValue({
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: null }),
          }),
        }),
        auth: { admin: { updateUserById: jest.fn().mockResolvedValue({ error: null }) } },
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      const result = await service.enable('u1', '123456', 'SECRET');
      expect(result.backupCodes).toHaveLength(8);
      expect(result.message).toContain('exitosamente');
    });

    it('should throw BadRequestException if token is invalid', async () => {
      (verifySync as jest.Mock).mockReturnValueOnce({ valid: false });

      await expect(service.enable('u1', 'wrong', 'SECRET')).rejects.toThrow(BadRequestException);
    });

    it('should rollback and throw if session invalidation fails', async () => {
      const adminClient = {
        from: jest.fn().mockReturnValue({
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: null }),
          }),
        }),
        auth: {
          admin: { updateUserById: jest.fn().mockResolvedValue({ error: { message: 'Fail' } }) },
        },
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      await expect(service.enable('u1', '123456', 'SECRET')).rejects.toThrow(
        InternalServerErrorException,
      );
      expect(adminClient.from).toHaveBeenCalledWith('profiles');
    });
  });

  describe('verify', () => {
    it('should verify code successfully', async () => {
      sessionStore.get.mockResolvedValue({ userId: 'u1', accessToken: 'tk' });
      const getProfile = jest.fn().mockResolvedValue({ id: 'u1', totp_secret: 'SECRET' });

      const result = await service.verify('temp', '123456', getProfile);
      expect(result.userId).toBe('u1');
      expect(sessionStore.delete).toHaveBeenCalledWith('temp_token:temp');
    });

    it('should verify via backup code', async () => {
      const backupCode = 'backup1';
      const hashedBackup = crypto.createHash('sha256').update(backupCode).digest('hex');

      (verifySync as jest.Mock).mockReturnValueOnce({ valid: false }); // TOTP fails

      sessionStore.get.mockResolvedValue({ userId: 'u1', accessToken: 'tk' });
      const getProfile = jest
        .fn()
        .mockResolvedValue({ id: 'u1', totp_secret: 'SECRET', backup_codes: [hashedBackup] });

      const adminClient = {
        from: jest.fn().mockReturnValue({
          update: jest.fn().mockReturnValue({ eq: jest.fn().mockResolvedValue({}) }),
        }),
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      const result = await service.verify('temp', backupCode, getProfile);
      expect(result.userId).toBe('u1');
    });

    it('should throw if temp token is missing', async () => {
      sessionStore.get.mockResolvedValue(null);
      await expect(service.verify('bad', '123', jest.fn())).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('disable', () => {
    it('should disable 2FA', async () => {
      const profile = { two_factor_enabled: true, totp_secret: 'SECRET' };
      const adminClient = {
        from: jest.fn().mockReturnValue({
          update: jest.fn().mockReturnValue({ eq: jest.fn().mockResolvedValue({ error: null }) }),
        }),
      };
      supabaseService.getAdminClient.mockReturnValue(adminClient);

      const result = await service.disable('u1', '123456', profile as any);
      expect(result.message).toContain('exitosamente');
    });
  });
});
