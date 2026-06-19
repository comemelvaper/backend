import { Test, TestingModule } from '@nestjs/testing';
import { InternalServerErrorException, NotFoundException, Logger } from '@nestjs/common';
import { PromosService } from './promos.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('PromosService', () => {
  let service: PromosService;
  let supabaseService: SupabaseService;

  const createMockChain = () => {
    const chain: any = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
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
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});

    activeChain = createMockChain();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PromosService,
        {
          provide: SupabaseService,
          useValue: { getAdminClient: jest.fn().mockReturnValue(activeChain) },
        },
      ],
    }).compile();

    service = module.get<PromosService>(PromosService);
    supabaseService = module.get<SupabaseService>(SupabaseService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getActivePromos()', () => {
    it('should return active promos and use cache', async () => {
      const mockPromos = [{ id: '1', active: true }];
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: mockPromos, error: null }));

      // First call - fetch from Supabase
      const res1 = await service.getActivePromos();
      expect(res1).toEqual(mockPromos);
      expect(activeChain.from).toHaveBeenCalledWith('promos');

      // Second call - should use cache (then() won't be called again)
      const res2 = await service.getActivePromos();
      expect(res2).toEqual(mockPromos);
      expect(activeChain.from).toHaveBeenCalledTimes(1);
    });

    it('should throw InternalServerErrorException on error', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: null, error: { message: 'DB Fail' } }),
      );
      await expect(service.getActivePromos()).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('getAllPromos()', () => {
    it('should return all promos', async () => {
      const mockPromos = [{ id: '1' }, { id: '2' }];
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: mockPromos, error: null }));

      const res = await service.getAllPromos();
      expect(res).toEqual(mockPromos);
      expect(activeChain.limit).toHaveBeenCalledWith(200);
    });

    it('should throw on error', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: null, error: { message: 'Fail' } }),
      );
      await expect(service.getAllPromos()).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('createPromo()', () => {
    it('should create a promo and invalidate cache', async () => {
      const dto = { coupon_code: 'SAVE10', text_es: 'Ahorra 10', text_en: 'Save 10' };
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { ...dto, id: 'new' }, error: null }),
      );

      // Seed cache
      (service as any).cache.set('promos:active', { data: [], expiresAt: Date.now() + 1000 });

      const res = await service.createPromo(dto);
      expect(res.id).toBe('new');
      expect((service as any).cache.has('promos:active')).toBe(false);
    });

    it('should throw on error', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: { message: 'Fail' } }));
      await expect(service.createPromo({} as any)).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('updatePromo()', () => {
    it('should update promo if found', async () => {
      const dto = { active: false, coupon_code: 'NEW', text_es: 'ES', text_en: 'EN' };
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: '1', active: false }, error: null }),
      );

      const res = await service.updatePromo('1', dto);
      expect(res.active).toBe(false);
      expect(activeChain.update).toHaveBeenCalledWith(
        expect.objectContaining({ coupon_code: 'NEW' }),
      );
    });

    it('should throw NotFoundException if promo not found', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: null, error: null }));
      await expect(service.updatePromo('non-existent', {})).rejects.toThrow(NotFoundException);
    });

    it('should throw on DB error', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: { message: 'Fail' } }));
      await expect(service.updatePromo('1', {})).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('deletePromo()', () => {
    it('should delete promo and invalidate cache', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null }));
      await service.deletePromo('1');
      expect(activeChain.delete).toHaveBeenCalled();
    });

    it('should throw on DB error', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: { message: 'Fail' } }));
      await expect(service.deletePromo('1')).rejects.toThrow(InternalServerErrorException);
    });
  });
});
