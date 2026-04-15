import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ProductsService } from './products.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';

describe('ProductsService', () => {
  let service: ProductsService;
  let module: TestingModule;

  /** Reusable chainable mock for Supabase query builder */
  const makeAdminClient = (): jest.Mocked<Record<string, jest.Mock>> => ({
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    neq: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    range: jest.fn().mockResolvedValue({ data: [], error: null, count: 0 }),
    single: jest.fn().mockResolvedValue({ data: null, error: null }),
    maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
  });

  let mockAdminClient: ReturnType<typeof makeAdminClient>;

  const mockSupabaseService = {
    getClient: jest.fn(),
    getAdminClient: jest.fn(),
  };

  const mockNotificationsService = {
    sendProductUpdateNotification: jest.fn().mockResolvedValue(undefined),
    sendAdminNotification: jest.fn().mockResolvedValue(undefined),
  };

  const mockEventEmitter = {
    emit: jest.fn(),
  };

  const mockCacheManager = {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    del: jest.fn().mockResolvedValue(undefined),
  };

  async function setup(): Promise<void> {
    module = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: SupabaseService, useValue: mockSupabaseService },
        { provide: NotificationsService, useValue: mockNotificationsService },
        { provide: EventEmitter2, useValue: mockEventEmitter },
        { provide: CACHE_MANAGER, useValue: mockCacheManager },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});

    mockAdminClient = makeAdminClient();
    mockSupabaseService.getAdminClient.mockReturnValue(mockAdminClient);
    await setup();
  });

  afterEach(async () => {
    await module.close();
  });

  it('should be defined', (): void => {
    expect(service).toBeDefined();
  });

  describe('findAll()', () => {
    it('should return all products', async (): Promise<void> => {
      const products = [{ id: '1', name: 'Test', created_at: '2024-01-01' }];
      mockAdminClient.order.mockResolvedValueOnce({ data: products, error: null });

      const result = await service.findAll();

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      expect(result[0].name).toBe('Test');
    });

    it('throws InternalServerErrorException on DB error', async (): Promise<void> => {
      mockAdminClient.order.mockResolvedValueOnce({
        data: null,
        error: { message: 'DB error' },
      });

      await expect(service.findAll()).rejects.toThrow('Error al cargar los productos');
    });
  });

  describe('create()', () => {
    const insertedProduct = {
      id: '1',
      name: 'Test Product',
      slug: 'test-product',
      price: 10,
      category: 'mugs',
      images: [],
      stock: 5,
      is_bestseller: false,
      featured: false,
      tags: [],
      description: '',
      created_at: '2024-01-01',
      updated_at: '2024-01-01',
    };

    beforeEach(() => {
      // app_config cache_version read
      mockAdminClient.single.mockResolvedValue({ data: { value: 0 }, error: null });
      // product insert
      mockAdminClient.single.mockResolvedValueOnce({ data: insertedProduct, error: null });
    });

    it('calls getAdminClient()', async (): Promise<void> => {
      await service.create({ name: 'New Product', slug: 'new-product' });
      expect(mockSupabaseService.getAdminClient).toHaveBeenCalled();
    });

    it('generates slug from name when slug not provided', async (): Promise<void> => {
      let capturedPayload: Record<string, unknown> | null = null;
      mockAdminClient.insert.mockImplementation((payload: Record<string, unknown>) => {
        capturedPayload = payload;
        return mockAdminClient;
      });

      await service.create({ name: 'My Cool Product' });

      expect(capturedPayload).not.toBeNull();
      expect((capturedPayload as Record<string, unknown>)['slug']).toBe('my-cool-product');
    });

    it('preserves explicit slug when provided', async (): Promise<void> => {
      let capturedPayload: Record<string, unknown> | null = null;
      mockAdminClient.insert.mockImplementation((payload: Record<string, unknown>) => {
        capturedPayload = payload;
        return mockAdminClient;
      });

      await service.create({ name: 'My Cool Product', slug: 'custom-slug' });

      expect(capturedPayload).not.toBeNull();
      expect((capturedPayload as Record<string, unknown>)['slug']).toBe('custom-slug');
    });

    it('throws BadRequestException when name is missing', async (): Promise<void> => {
      await expect(service.create({ slug: 'no-name' })).rejects.toThrow(
        'El nombre del producto es obligatorio',
      );
    });
  });

  describe('remove()', () => {
    it('throws NotFoundException when product does not exist', async (): Promise<void> => {
      mockAdminClient.maybeSingle.mockResolvedValueOnce({ data: null, error: null });

      await expect(service.remove('non-existent-id')).rejects.toThrow('Producto no encontrado');
    });
  });
});
