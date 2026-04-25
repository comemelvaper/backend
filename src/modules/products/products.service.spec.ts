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
  let notificationsService: NotificationsService;
  let mockSupabaseClient: any;

  const mockProduct = { id: 'p1', name: 'Test', price: 50 };

  beforeEach(async () => {
    mockSupabaseClient = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      ilike: jest.fn().mockReturnThis(),
      contains: jest.fn().mockReturnThis(),
      gte: jest.fn().mockReturnThis(),
      lte: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      range: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: null, error: null }),
      maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
    };

    // Make the client itself awaitable for delete/update
    (mockSupabaseClient as any).then = jest.fn().mockImplementation((resolve) => {
      resolve({ data: [], error: null });
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: SupabaseService, useValue: { getAdminClient: () => mockSupabaseClient } },
        {
          provide: NotificationsService,
          useValue: { sendProductUpdateNotification: jest.fn().mockResolvedValue(undefined) },
        },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
        { provide: CACHE_MANAGER, useValue: { get: jest.fn(), set: jest.fn(), del: jest.fn() } },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
    notificationsService = module.get<NotificationsService>(NotificationsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should return all products', async () => {
      mockSupabaseClient.order.mockResolvedValue({ data: [mockProduct], error: null });
      const result = await service.findAll();
      expect(result).toEqual([mockProduct]);
    });
  });

  describe('update', () => {
    it('should update product and notify if price changed', async () => {
      mockSupabaseClient.single.mockResolvedValueOnce({ data: { price: 40 }, error: null });
      mockSupabaseClient.maybeSingle.mockResolvedValueOnce({
        data: { ...mockProduct, price: 50 },
        error: null,
      });
      mockSupabaseClient.then.mockImplementationOnce((resolve) =>
        resolve({ data: [{ email: 'u@t' }], error: null }),
      );

      await service.update('p1', { price: 50 });
      await new Promise((r) => setTimeout(r, 10));
      expect(notificationsService.sendProductUpdateNotification).toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('should remove product', async () => {
      mockSupabaseClient.maybeSingle.mockResolvedValueOnce({ data: { id: 'p1' }, error: null });
      mockSupabaseClient.then.mockImplementationOnce((resolve) => resolve({ error: null })); // delete
      mockSupabaseClient.single.mockResolvedValueOnce({ data: { value: 1 }, error: null }); // cache version
      mockSupabaseClient.then.mockImplementationOnce((resolve) => resolve({ error: null })); // update app_config

      await service.remove('p1');
      expect(mockSupabaseClient.delete).toHaveBeenCalled();
    });
  });
});
