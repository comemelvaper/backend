import { Test, TestingModule } from '@nestjs/testing';
import { AdminService } from './admin.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { CouponsService } from '../coupons/coupons.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SiteConfigService } from '../site-config/site-config.service';
import { InternalServerErrorException, NotFoundException } from '@nestjs/common';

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
    jest.restoreAllMocks();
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
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      const couponsService = module.get<CouponsService>(CouponsService);
      (couponsService.findOne as jest.Mock).mockResolvedValue({
        id: 'c1',
        code: 'TEST',
        discount_type: 'percentage',
        discount_value: 10,
        expiry_date: null,
      });

      const notificationsService = module.get<NotificationsService>(NotificationsService);
      (notificationsService.sendCouponGift as jest.Mock).mockResolvedValue(undefined);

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
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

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

  describe('deleteUser()', () => {
    it('should call auth.admin.deleteUser', async () => {
      const mockAdminClient = {
        auth: { admin: { deleteUser: jest.fn().mockResolvedValue({ error: null }) } },
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      await service.deleteUser('u1');
      expect(mockAdminClient.auth.admin.deleteUser).toHaveBeenCalledWith('u1');
    });

    it('should throw InternalServerErrorException on error', async () => {
      const mockAdminClient = {
        auth: {
          admin: { deleteUser: jest.fn().mockResolvedValue({ error: { message: 'Fail' } }) },
        },
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      await expect(service.deleteUser('u1')).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('getCustomerHistory()', () => {
    it('should return consolidated history', async () => {
      const mockAdminClient = {
        from: jest.fn().mockImplementation(() => ({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          order: jest.fn().mockReturnThis(),
          maybeSingle: jest
            .fn()
            .mockResolvedValue({ data: { id: 'u1', full_name: 'Test' }, error: null }),
          then: jest
            .fn()
            .mockImplementation((fn) => Promise.resolve({ data: [], error: null }).then(fn)),
        })),
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      const result = await service.getCustomerHistory('u1');
      expect(result.customer.id).toBe('u1');
      expect(Array.isArray(result.orders)).toBe(true);
    });

    it('should throw NotFoundException if profile missing', async () => {
      const mockAdminClient = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      await expect(service.getCustomerHistory('u1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateSiteConfig()', () => {
    it('should update config and invalidate cache', async () => {
      const mockAdminClient = {
        from: jest.fn().mockReturnThis(),
        update: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({ error: null }),
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      const configService = module.get<SiteConfigService>(SiteConfigService);

      await service.updateSiteConfig('k1', 'v1');
      expect(configService.invalidateCache).toHaveBeenCalledWith('k1');
    });

    it('should throw on error', async () => {
      const mockAdminClient = {
        from: jest.fn().mockReturnThis(),
        update: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({ error: { message: 'Fail' } }),
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      await expect(service.updateSiteConfig('k1', 'v1')).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  it('getSiteConfig should call configService', async () => {
    const configService = module.get<SiteConfigService>(SiteConfigService);
    (configService.getConfig as jest.Mock).mockResolvedValue('val');
    const res = await service.getSiteConfig('k1');
    expect(res).toBe('val');
  });

  describe('getAllCustomersPaginated()', () => {
    it('should return paginated customers', async () => {
      const mockAdminClient = {
        auth: {
          admin: {
            listUsers: jest
              .fn()
              .mockResolvedValue({ data: { users: [{ id: 'u1', email: 'e' }] }, error: null }),
          },
        },
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        in: jest.fn().mockResolvedValue({ data: [{ id: 'u1', full_name: 'F' }], error: null }),
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      const result = await service.getAllCustomersPaginated({ page: 1, limit: 10 });
      expect(result.data.length).toBe(1);
    });
  });

  describe('getDashboardKpis()', () => {
    it('should calculate revenue and growth', async () => {
      const mockAdminClient = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          gte: jest.fn().mockReturnThis(),
          lte: jest.fn().mockReturnThis(),
          neq: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          then: jest
            .fn()
            .mockImplementation((fn) =>
              Promise.resolve({ data: [{ total_amount: 100 }], count: 1 }).then(fn),
            ),
        }),
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      const result = await service.getDashboardKpis();
      expect(result.revenueThisMonth).toBe(100);
    });

    it('should handle zero last month revenue', async () => {
      const mockAdminClient = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          gte: jest.fn().mockReturnThis(),
          lte: jest.fn().mockReturnThis(),
          neq: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          then: jest
            .fn()
            .mockImplementation((fn) => Promise.resolve({ data: [], count: 0 }).then(fn)),
        }),
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      // We need to differentiate the returns to ensure revenueThisMonth > 0 but revenueLastMonth = 0
      (mockAdminClient.from as jest.Mock)
        .mockReturnValueOnce({
          select: jest.fn().mockReturnThis(),
          gte: jest.fn().mockReturnThis(),
          neq: jest.fn().mockResolvedValue({ data: [{ total_amount: 100 }] }),
        })
        .mockReturnValueOnce({
          select: jest.fn().mockReturnThis(),
          gte: jest.fn().mockReturnThis(),
          lte: jest.fn().mockReturnThis(),
          neq: jest.fn().mockResolvedValue({ data: [] }),
        })
        .mockReturnValueOnce({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockResolvedValue({ count: 0 }),
        })
        .mockReturnValueOnce({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockResolvedValue({ count: 0 }),
        });

      const result = await service.getDashboardKpis();
      expect(result.revenueGrowth).toBeNull();
    });
  });

  describe('getAllProductTags()', () => {
    it('should use rpc and fallback to JS', async () => {
      const mockAdminClient = {
        rpc: jest.fn().mockResolvedValue({ data: [{ tag: 't1' }], error: null }),
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      const res = await service.getAllProductTags();
      expect(res).toEqual(['t1']);
    });

    it('should fallback to JS flatten if rpc fails', async () => {
      const mockAdminClient = {
        rpc: jest.fn().mockResolvedValue({ data: null, error: { message: 'Fail' } }),
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockResolvedValue({ data: [{ tags: ['t2'] }], error: null }),
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      const res = await service.getAllProductTags();
      expect(res).toEqual(['t2']);
    });
  });

  describe('batchUpdateTags()', () => {
    it('should handle replace mode', async () => {
      const mockAdminClient = {
        from: jest.fn().mockReturnThis(),
        update: jest.fn().mockReturnThis(),
        in: jest.fn().mockResolvedValue({ count: 5, error: null }),
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      const res = await service.batchUpdateTags(['p1'], ['new'], 'replace');
      expect(res.updated).toBe(5);
    });

    it('should handle add mode', async () => {
      const mockAdminClient = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        in: jest.fn().mockResolvedValue({ data: [{ id: 'p1', tags: ['old'] }], error: null }),
        upsert: jest.fn().mockResolvedValue({ count: 1, error: null }),
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      const res = await service.batchUpdateTags(['p1'], ['new'], 'add');
      expect(res.updated).toBe(1);
    });

    it('should handle remove mode', async () => {
      const mockAdminClient = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        in: jest
          .fn()
          .mockResolvedValue({ data: [{ id: 'p1', tags: ['old', 'rem'] }], error: null }),
        upsert: jest.fn().mockResolvedValue({ count: 1, error: null }),
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      const res = await service.batchUpdateTags(['p1'], ['rem'], 'remove');
      expect(res.updated).toBe(1);
    });
  });

  describe('uploadImage()', () => {
    it('should upload and return public url', async () => {
      const mockAdminClient = {
        storage: {
          from: jest.fn().mockReturnThis(),
          upload: jest.fn().mockResolvedValue({ error: null }),
          getPublicUrl: jest.fn().mockReturnValue({ data: { publicUrl: 'http://img' } }),
        },
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      const res = await service.uploadImage({
        originalname: 'a.jpg',
        buffer: Buffer.from(''),
        mimetype: 'image/jpeg',
      } as any);
      expect(res).toBe('http://img');
    });

    it('should throw on error', async () => {
      const mockAdminClient = {
        storage: {
          from: jest.fn().mockReturnThis(),
          upload: jest.fn().mockResolvedValue({ error: { message: 'Fail' } }),
        },
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      await expect(
        service.uploadImage({
          originalname: 'a.jpg',
          buffer: Buffer.from(''),
          mimetype: 'image/jpeg',
        } as any),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('uploadImages()', () => {
    it('should handle empty files', async () => {
      const res = await service.uploadImages([]);
      expect(res).toEqual([]);
    });

    it('should upload multiple files', async () => {
      jest.spyOn(service, 'uploadImage').mockResolvedValue('http://img');
      const res = await service.uploadImages([{ originalname: 'a.jpg' }] as any);
      expect(res).toEqual(['http://img']);
    });
  });

  describe('updateProductTags()', () => {
    it('should update tags', async () => {
      const mockAdminClient = {
        from: jest.fn().mockReturnThis(),
        update: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { id: 'p1' }, error: null }),
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      const res = await service.updateProductTags('p1', ['t1']);
      expect(res.id).toBe('p1');
    });

    it('should throw on error', async () => {
      const mockAdminClient = {
        from: jest.fn().mockReturnThis(),
        update: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ error: { message: 'Fail' } }),
      };
      const supabaseService = module.get<SupabaseService>(SupabaseService);
      (supabaseService.getAdminClient as jest.Mock).mockReturnValue(mockAdminClient);

      await expect(service.updateProductTags('p1', [])).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });
});
