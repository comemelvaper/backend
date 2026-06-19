import { Test, TestingModule } from '@nestjs/testing';
import { ProductsService } from './products.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

describe('ProductsService', () => {
  let service: ProductsService;
  let supabaseService: any;
  let notificationsService: any;
  let cacheManager: any;
  let eventEmitter: any;

  const mockClient: any = {
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    ilike: jest.fn().mockReturnThis(),
    contains: jest.fn().mockReturnThis(),
    gte: jest.fn().mockReturnThis(),
    lte: jest.fn().mockReturnThis(),
    range: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    single: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    then: jest.fn(),
    _lastTable: '',
  };

  beforeEach(async () => {
    mockClient.from.mockImplementation((table) => {
      mockClient._lastTable = table;
      return mockClient;
    });

    // Default successful mock
    mockClient.then.mockImplementation((resolve) => {
      let result = { data: null, error: null };
      if (mockClient._lastTable === 'app_config') result = { data: { value: 1 }, error: null };
      if (mockClient._lastTable === 'products') result = { data: [], error: null, count: 0 };
      if (mockClient._lastTable === 'product_stats') result = { data: [], error: null };
      if (mockClient._lastTable === 'newsletter_subscribers') result = { data: [], error: null };
      return resolve(result);
    });

    supabaseService = { getAdminClient: jest.fn().mockReturnValue(mockClient) };
    notificationsService = {
      sendProductUpdateNotification: jest.fn().mockResolvedValue(null),
    };
    cacheManager = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(null),
      del: jest.fn().mockResolvedValue(null),
    };
    eventEmitter = { emit: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: SupabaseService, useValue: supabaseService },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: EventEmitter2, useValue: eventEmitter },
        { provide: CACHE_MANAGER, useValue: cacheManager },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
    jest.clearAllMocks();
  });

  const setMockResponse = (data: any, error: any = null, count: number | null = null) => {
    mockClient.then.mockImplementationOnce((resolve) => resolve({ data, error, count }));
  };

  describe('findAll', () => {
    it('should return products', async () => {
      setMockResponse([{ id: '1', name: 'Product 1' }]);
      const result = await service.findAll();
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Product 1');
    });

    it('should throw InternalServerErrorException on error', async () => {
      setMockResponse(null, { message: 'DB Error' });
      await expect(service.findAll()).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('findAllPaginated', () => {
    it('should return cached results if available and not bypassed', async () => {
      cacheManager.get.mockResolvedValueOnce({ data: [{ id: 'cached' }], meta: { total: 1 } });
      const result = await service.findAllPaginated({});
      expect(result.data[0].id).toBe('cached');
      expect(cacheManager.get).toHaveBeenCalled();
    });

    it('should bypass cache if bypassCache option is true', async () => {
      setMockResponse({ value: 2 }); // getCacheVersion
      setMockResponse([{ id: 'db' }], null, 1); // fetchPaginatedFromDb
      setMockResponse([]); // fetchProductStatsMap

      const result = await service.findAllPaginated({}, { bypassCache: true });
      expect(result.data[0].id).toBe('db');
      expect(cacheManager.get).not.toHaveBeenCalled();
    });

    it('should apply all filters and price ranges', async () => {
      // Mock for getCacheVersion, fetchPaginatedFromDb, and fetchProductStatsMap
      mockClient.then.mockImplementation((resolve) => {
        if (mockClient._lastTable === 'app_config')
          return resolve({ data: { value: 1 }, error: null });
        if (mockClient._lastTable === 'products')
          return resolve({ data: [{ id: '1', price: 20 }], error: null, count: 1 });
        if (mockClient._lastTable === 'product_stats') return resolve({ data: [], error: null });
        return resolve({ data: null, error: null });
      });

      await service.findAllPaginated({
        category: 'cat1',
        search: 'test',
        occasion: 'occ1',
        budget: '0-30',
        sortBy: 'price',
        sortOrder: 'asc',
      });

      expect(mockClient.eq).toHaveBeenCalledWith('category', 'cat1');
      expect(mockClient.ilike).toHaveBeenCalledWith('name', '%test%');
      expect(mockClient.contains).toHaveBeenCalledWith('tags', ['occ1']);
      expect(mockClient.gte).toHaveBeenCalledWith('price', 0);
      expect(mockClient.lte).toHaveBeenCalledWith('price', 30);
      expect(mockClient.order).toHaveBeenCalledWith('price', { ascending: true });
    });

    it('should handle different budget ranges', async () => {
      mockClient.then.mockImplementation((resolve) => {
        if (mockClient._lastTable === 'app_config')
          return resolve({ data: { value: 1 }, error: null });
        if (mockClient._lastTable === 'products')
          return resolve({ data: [], error: null, count: 0 });
        if (mockClient._lastTable === 'product_stats') return resolve({ data: [], error: null });
        return resolve({ data: null, error: null });
      });

      await service.findAllPaginated({ budget: '30-60' });
      expect(mockClient.gte).toHaveBeenCalledWith('price', 30);
      expect(mockClient.lte).toHaveBeenCalledWith('price', 60);

      await service.findAllPaginated({ budget: '60+' });
      expect(mockClient.gte).toHaveBeenCalledWith('price', 60);
    });

    it('should throw InternalServerErrorException if DB query fails', async () => {
      setMockResponse({ value: 1 }); // getCacheVersion
      setMockResponse(null, { message: 'Error' }); // fetchPaginatedFromDb
      await expect(service.findAllPaginated({})).rejects.toThrow(InternalServerErrorException);
    });

    it('should fallback to local cache version if DB fails in getCacheVersion', async () => {
      mockClient.then.mockImplementation((resolve) => {
        if (mockClient._lastTable === 'app_config') throw new Error('DB Down');
        if (mockClient._lastTable === 'products')
          return resolve({ data: [], error: null, count: 0 });
        if (mockClient._lastTable === 'product_stats') return resolve({ data: [], error: null });
        return resolve({ data: null, error: null });
      });

      const result = await service.findAllPaginated({});
      expect(result.data).toBeDefined();
    });
  });

  describe('getBestsellers', () => {
    it('should return cached bestsellers if available', async () => {
      cacheManager.get.mockResolvedValueOnce([{ id: 'cached' }]);
      const result = await service.getBestsellers();
      expect(result[0].id).toBe('cached');
    });

    it('should fetch from DB on cache miss', async () => {
      setMockResponse([{ id: '1', is_bestseller: true }]); // products
      setMockResponse([{ id: '1', avg_rating: 4.5, review_count: 10 }]); // stats

      const result = await service.getBestsellers();
      expect(result[0].id).toBe('1');
      expect(cacheManager.set).toHaveBeenCalled();
    });

    it('should throw InternalServerErrorException on error', async () => {
      setMockResponse(null, { message: 'Error' });
      await expect(service.getBestsellers()).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('getFeatured', () => {
    it('should return cached featured products if available', async () => {
      cacheManager.get.mockResolvedValueOnce([{ id: 'cached' }]);
      const result = await service.getFeatured();
      expect(result[0].id).toBe('cached');
    });

    it('should fetch from DB on cache miss', async () => {
      setMockResponse([{ id: '1', featured: true }]); // products
      setMockResponse([{ id: '1', avg_rating: 4.5, review_count: 10 }]); // stats

      const result = await service.getFeatured();
      expect(result[0].id).toBe('1');
      expect(cacheManager.set).toHaveBeenCalled();
    });

    it('should throw InternalServerErrorException on error', async () => {
      setMockResponse(null, { message: 'Error' });
      await expect(service.getFeatured()).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('setBestseller', () => {
    it('should update bestseller status and clear cache', async () => {
      setMockResponse({ id: '1', is_bestseller: true });
      const result = await service.setBestseller('1', true);
      expect(result.is_bestseller).toBe(true);
      expect(cacheManager.del).toHaveBeenCalled();
      expect(eventEmitter.emit).toHaveBeenCalledWith('products.mutated', expect.any(Object));
    });

    it('should throw NotFoundException if product not found', async () => {
      setMockResponse(null);
      await expect(service.setBestseller('1', true)).rejects.toThrow(NotFoundException);
    });

    it('should throw InternalServerErrorException on error', async () => {
      setMockResponse(null, { message: 'Error' });
      await expect(service.setBestseller('1', true)).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('findOne', () => {
    it('should return a product with stats', async () => {
      setMockResponse({ id: '1', name: 'P1' }); // product
      setMockResponse([{ id: '1', avg_rating: 5, review_count: 1 }]); // stats
      const result = await service.findOne('1');
      expect(result.id).toBe('1');
      expect(result.avg_rating).toBe(5);
    });

    it('should throw NotFoundException if not found', async () => {
      setMockResponse(null);
      await expect(service.findOne('1')).rejects.toThrow(NotFoundException);
    });

    it('should throw InternalServerErrorException on error', async () => {
      setMockResponse(null, { message: 'Error' });
      await expect(service.findOne('1')).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('findBySlug', () => {
    it('should return a product by slug', async () => {
      setMockResponse({ id: '1', slug: 'p1' }); // product
      setMockResponse([{ id: '1', avg_rating: 5, review_count: 1 }]); // stats
      const result = await service.findBySlug('p1');
      expect(result.slug).toBe('p1');
    });

    it('should throw NotFoundException if not found', async () => {
      setMockResponse(null);
      await expect(service.findBySlug('p1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create a product and notify subscribers', async () => {
      setMockResponse({ id: '1', name: 'New Product', slug: 'new-product' }); // insert
      setMockResponse([{ email: 'test@test.com', full_name: 'Test' }]); // subscribers
      setMockResponse({ value: 1 }); // getCacheVersion for clear cache
      setMockResponse({}); // update app_config for clear cache

      const result = await service.create({ name: 'New Product' });
      expect(result.name).toBe('New Product');
      expect(eventEmitter.emit).toHaveBeenCalledWith('products.mutated', expect.any(Object));

      // Wait for async notification
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(notificationsService.sendProductUpdateNotification).toHaveBeenCalled();
    });

    it('should generate slug if not provided', async () => {
      setMockResponse({ id: '1', name: 'Product Name', slug: 'product-name' });
      const result = await service.create({ name: 'Product Name' });
      expect(result.slug).toBe('product-name');
    });

    it('should throw BadRequestException if name is missing', async () => {
      await expect(service.create({})).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException on duplicate name (23505)', async () => {
      setMockResponse(null, { code: '23505' });
      await expect(service.create({ name: 'Dup' })).rejects.toThrow(BadRequestException);
    });

    it('should throw InternalServerErrorException on other errors', async () => {
      setMockResponse(null, { code: '99999' });
      await expect(service.create({ name: 'Error' })).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('update', () => {
    it('should update product and notify if price changed', async () => {
      setMockResponse({ price: 100 }); // fetch old price
      setMockResponse({ id: '1', name: 'P', price: 120 }); // update
      setMockResponse([{ email: 'test@test.com' }]); // subscribers
      setMockResponse({ value: 1 }); // getCacheVersion for clear cache
      setMockResponse({}); // update app_config for clear cache

      const result = await service.update('1', { price: 120 });
      expect(result.price).toBe(120);

      // Wait for async notification
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(notificationsService.sendProductUpdateNotification).toHaveBeenCalled();
    });

    it('should update product without notifying if price is same', async () => {
      setMockResponse({ price: 100 }); // fetch old price
      setMockResponse({ id: '1', name: 'P', price: 100 }); // update
      setMockResponse({ value: 1 }); // getCacheVersion for clear cache
      setMockResponse({}); // update app_config for clear cache

      await service.update('1', { price: 100 });
      expect(notificationsService.sendProductUpdateNotification).not.toHaveBeenCalled();
    });

    it('should ignore unknown columns and log warning', async () => {
      const spy = jest.spyOn((service as any).logger, 'warn');
      setMockResponse({ id: '1' }); // update
      setMockResponse({ value: 1 }); // getCacheVersion for clear cache
      setMockResponse({}); // update app_config for clear cache

      await service.update('1', { name: 'New', unknown: 'val' } as any);
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('Ignoring unknown column "unknown"'),
      );
    });

    it('should throw NotFoundException if not found', async () => {
      setMockResponse(null); // update call (no price check since price is undefined)
      await expect(service.update('1', { name: 'N' })).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('should remove product and emit event', async () => {
      setMockResponse({ id: '1' }); // existing check
      setMockResponse({}); // delete
      setMockResponse({ value: 1 }); // getCacheVersion for clear cache
      setMockResponse({}); // update app_config for clear cache

      await service.remove('1');
      expect(mockClient.delete).toHaveBeenCalled();
      expect(eventEmitter.emit).toHaveBeenCalledWith('products.mutated', {
        action: 'delete',
        id: '1',
      });
    });

    it('should throw NotFoundException if not found', async () => {
      setMockResponse(null); // existing check
      await expect(service.remove('1')).rejects.toThrow(NotFoundException);
    });

    it('should throw InternalServerErrorException if fetch error', async () => {
      setMockResponse(null, { message: 'Error' }); // existing check
      await expect(service.remove('1')).rejects.toThrow(InternalServerErrorException);
    });

    it('should throw InternalServerErrorException if delete error', async () => {
      setMockResponse({ id: '1' }); // existing check
      setMockResponse(null, { message: 'Error' }); // delete
      await expect(service.remove('1')).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('notifySubscribers (private)', () => {
    it('should log error if fetching subscribers fails', async () => {
      const spy = jest.spyOn((service as any).logger, 'error');
      setMockResponse(null, { message: 'Sub Error' });
      await (service as any).notifySubscribers('P1', 'new_product');
      expect(spy).toHaveBeenCalledWith(expect.stringContaining('Error fetching subscribers'));
    });

    it('should log error if sending notification fails', async () => {
      const spy = jest.spyOn((service as any).logger, 'error');
      setMockResponse([{ email: 't@t.com' }]); // subscribers
      notificationsService.sendProductUpdateNotification.mockRejectedValueOnce(
        new Error('Send Fail'),
      );

      await (service as any).notifySubscribers('P1', 'new_product');
      // Wait for async loop
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(spy).toHaveBeenCalledWith(expect.stringContaining('Failed to notify t@t.com'));
    });
  });

  describe('clearProductsCache (private)', () => {
    it('should log warning if app_config update fails', async () => {
      const spy = jest.spyOn((service as any).logger, 'warn');
      mockClient.then.mockImplementation((resolve) => {
        if (mockClient._lastTable === 'app_config') throw new Error('DB Error');
        return resolve({ data: null, error: null });
      });
      await (service as any).clearProductsCache();
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to increment cache version'),
      );
    });
  });
});
