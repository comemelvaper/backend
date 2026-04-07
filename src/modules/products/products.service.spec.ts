import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ProductsService } from './products.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';

describe('ProductsService', () => {
  let service: ProductsService;
  let module: TestingModule;

  const mockSupabaseClient = {
    // ... (mock methods)
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    order: jest
      .fn()
      .mockResolvedValue({ data: [{ id: '1', name: 'Test' }], error: null }),
  };

  const mockAdminClient = {
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    order: jest
      .fn()
      .mockResolvedValue({ data: [{ id: '1', name: 'Test' }], error: null }),
    single: jest.fn().mockResolvedValue({
      data: { id: '1', name: 'Test Product', slug: 'test-product' },
      error: null,
    }),
  };

  const mockSupabaseService = {
    getClient: jest.fn().mockReturnValue(mockSupabaseClient),
    getAdminClient: jest.fn().mockReturnValue(mockAdminClient),
  };

  const mockNotificationsService = {
    sendProductUpdateNotification: jest.fn().mockResolvedValue(undefined),
    sendAdminNotification: jest.fn().mockResolvedValue(undefined),
  };

  async function setup(): Promise<void> {
    module = await Test.createTestingModule({
      providers: [
        ProductsService,
        {
          provide: SupabaseService,
          useValue: mockSupabaseService,
        },
        {
          provide: NotificationsService,
          useValue: mockNotificationsService,
        },
        {
          provide: CACHE_MANAGER,
          useValue: {
            get: jest.fn().mockResolvedValue(null),
            set: jest.fn().mockResolvedValue(undefined),
            del: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  }

  async function teardown(): Promise<void> {
    await module.close();
  }

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    mockAdminClient.from.mockReturnThis();
    mockAdminClient.select.mockReturnThis();
    mockAdminClient.insert.mockReturnThis();
    mockAdminClient.update.mockReturnThis();
    mockAdminClient.delete.mockReturnThis();
    mockAdminClient.eq.mockReturnThis();
    mockAdminClient.order.mockResolvedValue({
      data: [{ id: '1', name: 'Test' }],
      error: null,
    });
    mockAdminClient.single.mockResolvedValue({
      data: { id: '1', name: 'Test Product', slug: 'test-product' },
      error: null,
    });
    mockSupabaseService.getAdminClient.mockReturnValue(mockAdminClient);
    return setup();
  });
  afterEach(() => teardown());

  it('should be defined', (): void => {
    expect(service).toBeDefined();
  });

  it('should return all products', async (): Promise<void> => {
    const result = await service.findAll();
    expect(result).toBeDefined();
    expect(Array.isArray(result)).toBe(true);
    expect(result[0].name).toBe('Test');
  });

  it('create() calls getAdminClient()', async (): Promise<void> => {
    await service.create({ name: 'New Product', slug: 'new-product' });

    expect(mockSupabaseService.getAdminClient).toHaveBeenCalled();
  });

  it('create() generates slug from name when slug not provided', async (): Promise<void> => {
    let capturedPayload: Record<string, unknown> | null = null;

    mockAdminClient.insert.mockImplementation(
      (payload: Record<string, unknown>) => {
        capturedPayload = payload;
        return mockAdminClient;
      },
    );

    await service.create({ name: 'My Cool Product' });

    expect(capturedPayload).not.toBeNull();
    expect(
      (capturedPayload as unknown as Record<string, unknown>)['slug'],
    ).toBe('my-cool-product');
  });

  it('create() preserves explicit slug when provided', async (): Promise<void> => {
    let capturedPayload: Record<string, unknown> | null = null;

    mockAdminClient.insert.mockImplementation(
      (payload: Record<string, unknown>) => {
        capturedPayload = payload;
        return mockAdminClient;
      },
    );

    await service.create({ name: 'My Cool Product', slug: 'custom-slug' });

    expect(capturedPayload).not.toBeNull();
    expect(
      (capturedPayload as unknown as Record<string, unknown>)['slug'],
    ).toBe('custom-slug');
  });
});
