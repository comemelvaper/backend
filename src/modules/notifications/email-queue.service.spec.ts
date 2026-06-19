import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { EmailQueueService } from './email-queue.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

// Mock Resend
jest.mock('resend', () => {
  return {
    Resend: jest.fn().mockImplementation(() => ({
      emails: {
        send: jest.fn().mockResolvedValue({ data: { id: 'test-send-id' }, error: null }),
      },
    })),
  };
});

describe('EmailQueueService', () => {
  let service: EmailQueueService;
  let supabaseService: SupabaseService;
  let mockResendInstance: any;

  const createMockChain = () => {
    const chain: any = {
      from: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      match: jest.fn().mockReturnThis(),
      lte: jest.fn().mockReturnThis(),
      lt: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      // Mock the thenable behavior of Postgrest builder
      then: jest.fn().mockImplementation((callback) => callback({ data: [], error: null })),
    };
    return chain;
  };

  let activeChain: any;

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});

    activeChain = createMockChain();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailQueueService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockImplementation((key) => {
              if (key === 'RESEND_API_KEY') return 'test-key';
              if (key === 'RESEND_FROM_EMAIL') return 'test@marta.com';
              return null;
            }),
          },
        },
        {
          provide: SupabaseService,
          useValue: { getAdminClient: jest.fn().mockReturnValue(activeChain) },
        },
      ],
    }).compile();

    service = module.get<EmailQueueService>(EmailQueueService);
    supabaseService = module.get<SupabaseService>(SupabaseService);
    mockResendInstance = (service as any).resend;
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('processQueue()', () => {
    it('should process pending emails', async () => {
      const mockEmail = {
        id: '1',
        to_email: 'to@t.com',
        subject: 'S',
        html: 'H',
        status: 'pending',
      };

      // Usamos mockImplementation sobre then() para devolver valores distintos en llamadas secuenciales
      activeChain.then
        .mockImplementationOnce((cb: any) => cb({ data: [], error: null })) // 1. Recuperación
        .mockImplementationOnce((cb: any) => cb({ data: [mockEmail], error: null })) // 2. Obtener
        .mockImplementationOnce((cb: any) => cb({ data: [mockEmail], error: null })) // 3. Bloquear
        .mockImplementationOnce((cb: any) => cb({ data: [], error: null })); // 4. Marca final

      await service.processQueue();
      expect(mockResendInstance.emails.send).toHaveBeenCalled();
    });
  });
});
