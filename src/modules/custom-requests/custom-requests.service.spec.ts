import { Test, TestingModule } from '@nestjs/testing';
import { CustomRequestsService } from './custom-requests.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';

describe('CustomRequestsService', () => {
  let service: CustomRequestsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomRequestsService,
        {
          provide: SupabaseService,
          useValue: {
            getAdminClient: jest.fn().mockReturnValue({
              from: jest.fn().mockReturnThis(),
              select: jest.fn().mockReturnThis(),
              insert: jest.fn().mockReturnThis(),
              update: jest.fn().mockReturnThis(),
              delete: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              order: jest.fn().mockReturnThis(),
              range: jest.fn().mockReturnThis(),
              single: jest.fn().mockReturnThis(),
            }),
          },
        },
        {
          provide: NotificationsService,
          useValue: {
            sendAdminNotification: jest.fn().mockResolvedValue(undefined),
            sendCustomRequestResponse: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<CustomRequestsService>(CustomRequestsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
