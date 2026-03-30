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
  getAdminClient: jest.Mock<MockSupabaseClient>;
}

describe('AuthService', () => {
  let service: AuthService;
  let supabase: MockSupabase;
  let notifications: Partial<NotificationsService>;
  let module: TestingModule;

  beforeEach(async () => {
    const mockClient = {
      auth: {
        signInWithPassword: jest.fn(),
        signUp: jest.fn(),
        getUser: jest.fn(),
      },
      from: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      single: jest.fn(),
      maybeSingle: jest.fn(),
      eq: jest.fn().mockReturnThis(),
    } as unknown;

    const mockAdminClient = {
      auth: {
        admin: {
          createUser: jest.fn(),
          generateLink: jest.fn(),
          getUserById: jest.fn(),
        },
      },
      from: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      single: jest.fn(),
      maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      eq: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
    } as unknown;

    supabase = {
      getClient: jest.fn().mockReturnValue(mockClient),
      getAdminClient: jest.fn().mockReturnValue(mockAdminClient),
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
    // signIn first checks profile via adminClient, then authenticates via client
    // Mock adminClient.from('profiles').select().eq().maybeSingle() to return no profile
    const adminClient = supabase.getAdminClient();
    (adminClient as MockSupabaseClient).from.mockReturnThis();
    (adminClient as unknown as { select: jest.Mock }).select.mockReturnThis();
    (adminClient as unknown as { eq: jest.Mock }).eq.mockReturnThis();
    (
      adminClient as unknown as { maybeSingle: jest.Mock }
    ).maybeSingle.mockResolvedValue({
      data: null,
      error: null,
    });

    await expect(service.signIn('a@b.com', '123')).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
