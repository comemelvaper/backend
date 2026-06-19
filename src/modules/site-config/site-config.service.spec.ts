import { Test, TestingModule } from '@nestjs/testing';
import { SiteConfigService } from './site-config.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { InternalServerErrorException } from '@nestjs/common';

describe('SiteConfigService', () => {
  let service: SiteConfigService;
  let mockClient: any;

  beforeEach(async () => {
    mockClient = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      upsert: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockReturnThis(),
      single: jest.fn().mockReturnThis(),
      then: jest.fn((resolve) => resolve({ data: [], error: null })),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SiteConfigService,
        {
          provide: SupabaseService,
          useValue: { getAdminClient: () => mockClient },
        },
      ],
    }).compile();

    service = module.get<SiteConfigService>(SiteConfigService);
  });

  describe('getAllConfig', () => {
    it('should fetch and cache all config', async () => {
      const mockData = [{ key: 'k1', value: 'v1' }];
      mockClient.then.mockImplementationOnce((resolve) => resolve({ data: mockData, error: null }));

      const res = await service.getAllConfig();
      expect(res).toEqual(mockData);

      // Test cache
      const res2 = await service.getAllConfig();
      expect(res2).toEqual(mockData);
      expect(mockClient.from).toHaveBeenCalledTimes(1);
    });

    it('should handle DB error gracefully', async () => {
      mockClient.then.mockImplementationOnce((resolve) =>
        resolve({ data: null, error: { message: 'Fail' } }),
      );
      const res = await service.getAllConfig();
      expect(res).toEqual([]);
    });

    it('should handle unexpected error', async () => {
      mockClient.then.mockImplementationOnce((resolve, reject) => reject(new Error('Boom')));
      const res = await service.getAllConfig();
      expect(res).toEqual([]);
    });
  });

  describe('getConfig', () => {
    it('should return cached value', async () => {
      // Pre-warm cache
      (service as any).cache.set('k1', { value: 'v1', cachedAt: Date.now() });
      const res = await service.getConfig('k1');
      expect(res).toBe('v1');
      expect(mockClient.from).not.toHaveBeenCalled();
    });

    it('should fetch from DB if not cached', async () => {
      mockClient.then.mockImplementationOnce((resolve) =>
        resolve({ data: { value: 'v2' }, error: null }),
      );
      const res = await service.getConfig('k2');
      expect(res).toBe('v2');
      expect(mockClient.eq).toHaveBeenCalledWith('key', 'k2');
    });

    it('should return null on error', async () => {
      mockClient.then.mockImplementationOnce((resolve) =>
        resolve({ data: null, error: { message: 'Fail' } }),
      );
      const res = await service.getConfig('k3');
      expect(res).toBeNull();
    });
  });

  describe('getConfigBatch', () => {
    it('should handle mixed cached and missing keys', async () => {
      (service as any).cache.set('k1', { value: 'v1', cachedAt: Date.now() });
      mockClient.then.mockImplementationOnce((resolve) =>
        resolve({ data: [{ key: 'k2', value: 'v2' }], error: null }),
      );

      const res = await service.getConfigBatch(['k1', 'k2', 'k3']);
      expect(res).toEqual({ k1: 'v1', k2: 'v2', k3: null });
    });

    it('should handle DB error in batch', async () => {
      mockClient.then.mockImplementationOnce((resolve) =>
        resolve({ data: null, error: { message: 'DB Fail' } }),
      );
      const res = await service.getConfigBatch(['missing']);
      expect(res).toEqual({ missing: null });
    });

    it('should handle unexpected error in batch', async () => {
      mockClient.then.mockImplementationOnce((_, reject) => reject(new Error('Boom')));
      const res = await service.getConfigBatch(['error']);
      expect(res).toEqual({ error: null });
    });

    it('should handle empty keys array', async () => {
      const res = await service.getConfigBatch([]);
      expect(res).toEqual({});
    });
  });

  describe('setConfig', () => {
    it('should upsert and invalidate cache', async () => {
      const mockResult = { key: 'k1', value: 'v1' };
      mockClient.then.mockImplementationOnce((resolve) =>
        resolve({ data: mockResult, error: null }),
      );

      const res = await service.setConfig('k1', 'v1');
      expect(res).toEqual(mockResult);
      expect(mockClient.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ key: 'k1', value: 'v1' }),
        expect.anything(),
      );
    });

    it('should throw InternalServerErrorException on error', async () => {
      mockClient.then.mockImplementationOnce((resolve) =>
        resolve({ data: null, error: { message: 'Fail' } }),
      );
      await expect(service.setConfig('k1', 'v1')).rejects.toThrow(InternalServerErrorException);
    });

    it('should throw InternalServerErrorException on unexpected error', async () => {
      mockClient.then.mockImplementationOnce((_, reject) => reject(new Error('Boom')));
      await expect(service.setConfig('k1', 'v1')).rejects.toThrow(
        'Error inesperado al guardar configuración',
      );
    });
  });

  describe('setConfigBatch', () => {
    it('should upsert multiple rows', async () => {
      mockClient.then.mockImplementationOnce((resolve) => resolve({ error: null }));
      const res = await service.setConfigBatch({ k1: 'v1', k2: 'v2' });
      expect(res).toBe(2);
    });

    it('should throw on DB error', async () => {
      mockClient.then.mockImplementationOnce((resolve) => resolve({ error: { message: 'Fail' } }));
      await expect(service.setConfigBatch({ k1: 'v1' })).rejects.toThrow(
        InternalServerErrorException,
      );
    });

    it('should throw on unexpected error', async () => {
      mockClient.then.mockImplementationOnce((_, reject) => reject(new Error('Boom')));
      await expect(service.setConfigBatch({ k1: 'v1' })).rejects.toThrow(
        'Error inesperado al guardar configuraciones',
      );
    });

    it('should return 0 for empty entries', async () => {
      const res = await service.setConfigBatch({});
      expect(res).toBe(0);
    });
  });

  describe('deleteConfig', () => {
    it('should delete and invalidate cache', async () => {
      mockClient.then.mockImplementationOnce((resolve) => resolve({ error: null }));
      await service.deleteConfig('k1');
      expect(mockClient.delete).toHaveBeenCalled();
    });

    it('should throw on DB error', async () => {
      mockClient.then.mockImplementationOnce((resolve) => resolve({ error: { message: 'Fail' } }));
      await expect(service.deleteConfig('k1')).rejects.toThrow(InternalServerErrorException);
    });

    it('should throw on unexpected error', async () => {
      mockClient.then.mockImplementationOnce((_, reject) => reject(new Error('Boom')));
      await expect(service.deleteConfig('k1')).rejects.toThrow(
        'Error inesperado al eliminar configuración',
      );
    });
  });

  describe('cache invalidation', () => {
    it('should invalidate all cache', () => {
      (service as any).cache.set('k1', { value: 'v1', cachedAt: Date.now() });
      (service as any).allConfigCache = { data: [], cachedAt: Date.now() };
      service.invalidateAllCache();
      expect((service as any).cache.size).toBe(0);
      expect((service as any).allConfigCache).toBeNull();
    });
  });

  describe('onModuleInit', () => {
    it('should pre-warm cache', async () => {
      mockClient.then.mockImplementationOnce((resolve) => resolve({ data: [], error: null }));
      await service.onModuleInit();
      expect(mockClient.from).toHaveBeenCalledWith('site_config');
    });

    it('should handle pre-warm failure gracefully', async () => {
      mockClient.then.mockImplementationOnce((resolve, reject) => reject(new Error('Fail')));
      await expect(service.onModuleInit()).resolves.not.toThrow();
    });
  });
});
