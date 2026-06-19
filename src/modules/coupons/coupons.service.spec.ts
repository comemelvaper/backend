import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { CouponsService } from './coupons.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('CouponsService', () => {
  let service: CouponsService;
  let supabaseService: SupabaseService;

  const createMockChain = () => {
    const chain: any = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      or: jest.fn().mockReturnThis(),
      ilike: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      single: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockReturnThis(),
      then: jest.fn().mockImplementation((cb) => cb({ data: [], error: null })),
    };
    return chain;
  };

  let activeChain: any;

  beforeEach(async () => {
    jest.clearAllMocks();
    activeChain = createMockChain();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CouponsService,
        {
          provide: SupabaseService,
          useValue: { getAdminClient: jest.fn().mockReturnValue(activeChain) },
        },
      ],
    }).compile();

    service = module.get<CouponsService>(CouponsService);
    supabaseService = module.get<SupabaseService>(SupabaseService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findActive()', () => {
    it('should filter out inactive or expired coupons', async () => {
      const mockCoupons = [
        { id: '1', code: 'C1', active: true, max_uses: 10, current_uses: 5 },
        { id: '2', code: 'C2', active: true, max_uses: 10, current_uses: 10 }, // Full
      ];
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: mockCoupons, error: null }));

      const result = await service.findActive();
      expect(result.length).toBe(1);
      expect(result[0].id).toBe('1');
    });
  });

  describe('validateCoupon()', () => {
    it('should return coupon if valid', async () => {
      const coupon = {
        code: 'SAVE10',
        active: true,
        max_uses: null,
        current_uses: 0,
        min_order_amount: 50,
      };
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: coupon, error: null }));

      const res = await service.validateCoupon('SAVE10', 100);
      expect(res).toEqual(coupon);
    });

    it('should throw BadRequestException if inactive', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { code: 'X', active: false }, error: null }),
      );
      await expect(service.validateCoupon('X')).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if expired', async () => {
      const pastDate = new Date(Date.now() - 100000).toISOString();
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { code: 'X', active: true, expiry_date: pastDate }, error: null }),
      );
      await expect(service.validateCoupon('X')).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if max uses reached', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { code: 'X', active: true, max_uses: 10, current_uses: 10 }, error: null }),
      );
      await expect(service.validateCoupon('X')).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if min order amount not met', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { code: 'X', active: true, min_order_amount: 100 }, error: null }),
      );
      await expect(service.validateCoupon('X', 50)).rejects.toThrow(BadRequestException);
    });
  });

  describe('CRUD', () => {
    it('should create coupon', async () => {
      const dto = { code: 'NEW' };
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'new', ...dto }, error: null }),
      );
      const res = await service.create(dto as any);
      expect(res.id).toBe('new');
    });

    it('should throw NotFoundException if update fails to find coupon', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: null, error: null }));
      await expect(service.update('1', {})).rejects.toThrow(NotFoundException);
    });
  });
});
