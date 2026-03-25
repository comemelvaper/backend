import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UnauthorizedException } from '@nestjs/common';

interface MockAuthClient {
  signInWithPassword: jest.Mock;
  signUp: jest.Mock;
  getUser: jest.Mock;
}

interface MockSupabaseClient {
  auth: MockAuthClient;
  from: jest.Mock;
  insert: jest.Mock;
  select: jest.Mock;
  single: jest.Mock;
}

interface MockSupabase {
  getClient: jest.Mock<MockSupabaseClient>;
}

describe('AuthService', () => {
  let service: AuthService;
  let supabase: MockSupabase;
  let notifications: Partial<NotificationsService>;
  let module: TestingModule;

  beforeEach(async () => {
    // ... (mock setups)
    supabase = {
      getClient: jest.fn().mockReturnValue({
        auth: {
          signInWithPassword: jest.fn(),
          signUp: jest.fn(),
          getUser: jest.fn(),
        },
        from: jest.fn().mockReturnThis(),
        insert: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        single: jest.fn(),
      } as unknown),
    };

    notifications = {
      sendVerificationEmail: jest.fn().mockResolvedValue({}),
      sendAdminNotification: jest.fn().mockResolvedValue({}),
    };

    module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: SupabaseService, useValue: supabase },
        { provide: NotificationsService, useValue: notifications },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  afterEach(async () => {
    await module.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should throw UnauthorizedException on invalid credentials', async () => {
    supabase.getClient().auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: { message: 'Invalid' },
    });
    await expect(service.signIn('a@b.com', '123')).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
