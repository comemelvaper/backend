import { Test, TestingModule } from '@nestjs/testing';
import { SiteConfigService } from './site-config.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { InternalServerErrorException } from '@nestjs/common';

describe('SiteConfigService', () => {
  let service: SiteConfigService;
  let supabaseService: SupabaseService;

  const mockDbConfig = {
    key: 'site_title',
    value: 'Marta Subliarte',
    updated_at: new Date().toISOString(),
  };

  const mockSupabaseClient = {
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn(),
    single: jest.fn(),
    upsert: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
  };

  const mockSupabaseService = {
    getAdminClient: jest.fn().mockReturnValue(mockSupabaseClient),
  };

  beforeEach(async () => {
    // Reset all mock builder methods to return 'this'
    mockSupabaseClient.from.mockReturnThis();
    mockSupabaseClient.select.mockReturnThis();
    mockSupabaseClient.eq.mockReturnThis();
    mockSupabaseClient.in.mockReturnThis();
    mockSupabaseClient.upsert.mockReturnThis();
    mockSupabaseClient.delete.mockReturnThis();

    // Reset final execution methods
    mockSupabaseClient.maybeSingle.mockReset();
    mockSupabaseClient.single.mockReset();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SiteConfigService,
        {
          provide: SupabaseService,
          useValue: mockSupabaseService,
        },
      ],
    }).compile();

    service = module.get<SiteConfigService>(SiteConfigService);
    supabaseService = module.get<SupabaseService>(SupabaseService);

    // Clear internal cache between tests
    service.invalidateAllCache();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getAllConfig', () => {
    it('should fetch all config and cache it', async () => {
      mockSupabaseClient.select.mockResolvedValue({ data: [mockDbConfig], error: null });

      const result = await service.getAllConfig();

      expect(supabaseService.getAdminClient).toHaveBeenCalled();
      expect(result).toEqual([mockDbConfig]);

      // Verify caching by calling again (should not call supabase)
      jest.clearAllMocks();
      const cachedResult = await service.getAllConfig();
      expect(supabaseService.getAdminClient).not.toHaveBeenCalled();
      expect(cachedResult).toEqual([mockDbConfig]);
    });

    it('should return empty array on error', async () => {
      mockSupabaseClient.select.mockResolvedValue({ data: null, error: { message: 'DB Error' } });
      const result = await service.getAllConfig();
      expect(result).toEqual([]);
    });
  });

  describe('getConfig', () => {
    it('should fetch individual key and cache it', async () => {
      mockSupabaseClient.maybeSingle.mockResolvedValue({ data: mockDbConfig, error: null });

      const result = await service.getConfig('site_title');

      expect(result).toBe('Marta Subliarte');

      // Verify caching
      jest.clearAllMocks();
      const cachedResult = await service.getConfig('site_title');
      expect(supabaseService.getAdminClient).not.toHaveBeenCalled();
      expect(cachedResult).toBe('Marta Subliarte');
    });

    it('should handle missing key', async () => {
      mockSupabaseClient.maybeSingle.mockResolvedValue({ data: null, error: null });
      const result = await service.getConfig('missing_key');
      expect(result).toBeNull();
    });
  });

  describe('getConfigBatch', () => {
    it('should fetch multiple keys and cache them', async () => {
      // select() must return this so in() can be called
      mockSupabaseClient.select.mockReturnThis();
      mockSupabaseClient.in.mockResolvedValue({
        data: [mockDbConfig, { key: 'theme', value: 'dark' }],
        error: null,
      });

      const result = await service.getConfigBatch(['site_title', 'theme', 'missing']);

      expect(result).toEqual({
        site_title: 'Marta Subliarte',
        theme: 'dark',
        missing: null,
      });

      // Verify individual caching
      jest.clearAllMocks();
      expect(await service.getConfig('theme')).toBe('dark');
      expect(supabaseService.getAdminClient).not.toHaveBeenCalled();
    });
  });

  describe('setConfig', () => {
    it('should upsert and invalidate cache', async () => {
      mockSupabaseClient.upsert.mockReturnThis();
      mockSupabaseClient.select.mockReturnThis();
      mockSupabaseClient.single.mockResolvedValue({ data: mockDbConfig, error: null });

      // Prime the cache
      service['cache'].set('site_title', { value: 'Old', cachedAt: Date.now() });

      const result = await service.setConfig('site_title', 'New Value');

      expect(result).toEqual(mockDbConfig);
      expect(service['cache'].has('site_title')).toBe(false); // Cache invalidated
    });

    it('should throw InternalServerErrorException on error', async () => {
      mockSupabaseClient.upsert.mockReturnThis();
      mockSupabaseClient.select.mockReturnThis();
      mockSupabaseClient.single.mockResolvedValue({
        data: null,
        error: { message: 'Constraint fail' },
      });
      await expect(service.setConfig('k', 'v')).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('deleteConfig', () => {
    it('should delete and invalidate cache', async () => {
      mockSupabaseClient.delete.mockReturnThis();
      mockSupabaseClient.eq.mockResolvedValue({ error: null });

      await service.deleteConfig('site_title');

      expect(mockSupabaseClient.delete).toHaveBeenCalled();
      expect(mockSupabaseClient.eq).toHaveBeenCalledWith('key', 'site_title');
    });
  });

  describe('cache invalidation', () => {
    it('should clear all cache', () => {
      service['cache'].set('k', { value: 'v', cachedAt: Date.now() });
      service.invalidateAllCache();
      expect(service['cache'].size).toBe(0);
    });
  });
});
