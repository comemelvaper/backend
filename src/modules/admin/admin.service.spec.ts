import { Test, TestingModule } from '@nestjs/testing';
import { AdminService } from './admin.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { CouponsService } from '../coupons/coupons.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SiteConfigService } from '../site-config/site-config.service';

describe('AdminService', () => {
  let service: AdminService;
  let module: TestingModule;

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        AdminService,
        {
          provide: SupabaseService,
          useValue: {
            getClient: jest.fn(),
            getAdminClient: jest.fn(),
          },
        },
        {
          provide: CouponsService,
          useValue: { findOne: jest.fn() },
        },
        {
          provide: NotificationsService,
          useValue: { sendCouponGift: jest.fn() },
        },
        {
          provide: SiteConfigService,
          useValue: { getConfig: jest.fn(), invalidateCache: jest.fn() },
        },
      ],
    }).compile();

    service = module.get<AdminService>(AdminService);
  });

  afterEach(async () => {
    await module.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('sendCouponBulk()', () => {
    it('should return { sent: 1, failed: 0 } when all succeed', async () => {
      const mockAdminClient = {
        auth: {
          admin: {
            getUserById: jest.fn().mockResolvedValue({
              data: { user: { email: 'a@test.com' } },
              error: null,
            }),
            listUsers: jest.fn().mockResolvedValue({
              data: { users: [{ id: 'u1', email: 'a@test.com' }] },
              error: null,
            }),
          },
        },
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            in: jest.fn().mockResolvedValue({
              data: [{ id: 'u1', full_name: 'Test' }],
              error: null,
            }),
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: { full_name: 'Test' },
                error: null,
              }),
            }),
          }),
        }),
      };

      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(
        mockAdminClient,
      );

      const couponsService = module.get<CouponsService>(CouponsService);
      (couponsService.findOne as jest.Mock).mockResolvedValue({
        id: 'c1',
        code: 'TEST',
        discount_type: 'percentage',
        discount_value: 10,
        expiry_date: null,
      });

      const notificationsService =
        module.get<NotificationsService>(NotificationsService);
      (notificationsService.sendCouponGift as jest.Mock).mockResolvedValue(
        undefined,
      );

      const result = await service.sendCouponBulk({
        userIds: ['u1'],
        couponId: 'c1',
      });
      expect(result).toEqual({ sent: 1, failed: 0 });
    });

    it('should return { sent: 0, failed: 1 } when user resolution fails', async () => {
      const mockAdminClient = {
        auth: {
          admin: {
            getUserById: jest.fn().mockResolvedValue({
              data: { user: null },
              error: { message: 'Not found' },
            }),
            listUsers: jest.fn().mockResolvedValue({
              data: { users: [] },
              error: null,
            }),
          },
        },
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            in: jest.fn().mockResolvedValue({
              data: [],
              error: null,
            }),
          }),
        }),
      };

      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(
        mockAdminClient,
      );

      const couponsService = module.get<CouponsService>(CouponsService);
      (couponsService.findOne as jest.Mock).mockResolvedValue({
        id: 'c1',
        code: 'TEST',
        discount_type: 'fixed',
        discount_value: 5,
        expiry_date: null,
      });

      const result = await service.sendCouponBulk({
        userIds: ['bad-user'],
        couponId: 'c1',
      });
      expect(result).toEqual({ sent: 0, failed: 1 });
    });
  });
});
