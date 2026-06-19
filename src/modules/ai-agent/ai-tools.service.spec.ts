import { Test, TestingModule } from '@nestjs/testing';
import { getLoggerToken } from 'nestjs-pino';
import { AiToolsService } from './ai-tools.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';

interface SupabaseServiceMock {
  getAdminClient: jest.Mock;
}

interface NotificationsServiceMock {
  sendAdminNotification: jest.Mock;
}

describe('AiToolsService', () => {
  let service: AiToolsService;
  let supabase: SupabaseServiceMock;
  let notifications: NotificationsServiceMock;
  const loggerMock = {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    trace: jest.fn(),
    fatal: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    supabase = {
      getAdminClient: jest.fn(),
    };
    notifications = {
      sendAdminNotification: jest.fn().mockResolvedValue(null),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiToolsService,
        { provide: SupabaseService, useValue: supabase },
        { provide: NotificationsService, useValue: notifications },
        { provide: getLoggerToken(AiToolsService.name), useValue: loggerMock },
      ],
    }).compile();

    service = module.get<AiToolsService>(AiToolsService);
  });

  describe('executeTool', () => {
    it('should handle unknown tool', async () => {
      const result = await service.executeTool('unknown', {});
      expect(result).toContain('Herramienta desconocida');
    });

    it('should handle errors in tool execution', async () => {
      supabase.getAdminClient.mockImplementation(() => {
        throw new Error('Crash');
      });
      const result = await service.executeTool('search_products', { query: 'taza' });
      expect(result).toContain('Error al ejecutar search_products');
      expect(loggerMock.error).toHaveBeenCalled();
    });
  });

  describe('toolSearchProducts', () => {
    it('should search products in DB', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            or: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue({
                data: [{ name: 'Taza', price: 10, slug: 'taza' }],
                error: null,
              }),
            }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);

      const result = await (service as any).toolSearchProducts('taza');
      const parsed = JSON.parse(result);
      expect(parsed.found).toBe(1);
      expect(parsed.products[0].name).toBe('Taza');
    });
  });

  describe('toolGetCategories', () => {
    it('should list categories with counts', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            order: jest
              .fn()
              .mockResolvedValue({ data: [{ name: 'Hogar', slug: 'hogar' }], error: null }),
          }),
        }),
      };
      // Mock second call for counts
      client.from
        .mockReturnValueOnce({
          select: jest.fn().mockReturnValue({
            order: jest
              .fn()
              .mockResolvedValue({ data: [{ name: 'Hogar', slug: 'hogar' }], error: null }),
          }),
        })
        .mockReturnValueOnce({
          select: jest.fn().mockResolvedValue({
            data: [{ category: 'hogar' }, { category: 'hogar' }],
            error: null,
          }),
        });

      supabase.getAdminClient.mockReturnValue(client);

      const result = await (service as any).toolGetCategories();
      const parsed = JSON.parse(result);
      expect(parsed.categories[0].product_count).toBe(2);
    });
  });

  describe('toolGetOrderStatus', () => {
    it('should return error if not authenticated', async () => {
      const result = await (service as any).toolGetOrderStatus('id');
      expect(result).toContain('no esta autenticado');
    });

    it('should return order status if authenticated', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest
                  .fn()
                  .mockResolvedValue({ data: { id: 'o1', status: 'shipped' }, error: null }),
              }),
            }),
          }),
        }),
      };
      // Mock second call for items
      client.from.mockReturnValueOnce(client.from()).mockReturnValueOnce({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockResolvedValue({
            data: [{ quantity: 1, unit_price: 10, products: { name: 'Taza' } }],
            error: null,
          }),
        }),
      });

      supabase.getAdminClient.mockReturnValue(client);

      const result = await (service as any).toolGetOrderStatus('o1', { user: { id: 'u1' } } as any);
      const parsed = JSON.parse(result);
      expect(parsed.status_label).toBe('Enviado');
    });
  });

  describe('toolGetActiveCoupons', () => {
    it('should list active coupons', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              or: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue({
                  data: [{ code: 'SALE10', discount_type: 'percentage', discount_value: 10 }],
                  error: null,
                }),
              }),
            }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);

      const result = await (service as any).toolGetActiveCoupons();
      expect(result).toContain('SALE10');
    });
  });

  describe('toolCreateWorkEntry', () => {
    it('should create work entry and items', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { id: 'w1' }, error: null }),
            }),
          }),
        }),
      };
      // Second from call for items
      client.from.mockReturnValueOnce(client.from()).mockReturnValueOnce({
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      supabase.getAdminClient.mockReturnValue(client);

      const input = {
        client_name: 'Test',
        title: 'Project',
        items: [{ product_name: 'Taza', quantity: 2, unit_price: 10 }],
        total_price: 20,
      };
      const result = await (service as any).toolCreateWorkEntry(input);
      expect(result).toContain('w1');
      expect(notifications.sendAdminNotification).toHaveBeenCalled();
    });
  });

  describe('toolCalculateQuote', () => {
    it('should calculate quote with percentage coupon', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            ilike: jest.fn().mockReturnValue({
              limit: jest.fn().mockReturnValue({
                maybeSingle: jest
                  .fn()
                  .mockResolvedValue({ data: { name: 'Taza', price: 10 }, error: null }),
              }),
            }),
          }),
        }),
      };
      // Third call for coupon
      client.from.mockReturnValueOnce(client.from()).mockReturnValueOnce({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              or: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { discount_type: 'percentage', discount_value: 10 },
                  error: null,
                }),
              }),
            }),
          }),
        }),
      });

      supabase.getAdminClient.mockReturnValue(client);

      const result = await (service as any).toolCalculateQuote({
        items: [{ product_name: 'Taza', quantity: 2 }],
        coupon_code: 'SALE10',
      });
      const parsed = JSON.parse(result);
      expect(parsed.total).toBe('18.00 EUR');
    });
  });

  describe('toolGetPortfolioItems', () => {
    it('should list portfolio items', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            order: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue({ data: [{ title: 'Item' }], error: null }),
            }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);
      const res = await (service as any).toolGetPortfolioItems();
      expect(res).toContain('Item');
    });
  });

  describe('toolGetLatestBlogPosts', () => {
    it('should list latest blog posts', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              order: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue({ data: [{ title: 'Post' }], error: null }),
              }),
            }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);
      const res = await (service as any).toolGetLatestBlogPosts();
      expect(res).toContain('Post');
    });
  });

  describe('toolGetSpecialEvents', () => {
    it('should list special events', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              order: jest.fn().mockResolvedValue({
                data: [{ event_type: 'boda', title: 'Boda' }],
                error: null,
              }),
            }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);
      const res = await (service as any).toolGetSpecialEvents();
      expect(res).toContain('Bodas');
    });
  });

  describe('toolUpdateWorkEntryStatus', () => {
    it('should update status and payment', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest
                .fn()
                .mockResolvedValue({ data: { id: 'w1', status: 'pending' }, error: null }),
            }),
          }),
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: null }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);

      const res = await (service as any).toolUpdateWorkEntryStatus({
        work_entry_id: 'w1',
        status: 'ready',
        is_paid: true,
      });
      expect(res).toContain('actualizado correctamente');
    });

    it('should return error if work entry not found', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);
      const res = await (service as any).toolUpdateWorkEntryStatus({ work_entry_id: 'none' });
      expect(res).toContain('no encontrado');
    });
  });

  describe('toolGetBusinessInfo', () => {
    it('should return business info', () => {
      const res = (service as any).toolGetBusinessInfo();
      expect(res).toContain('Marta Subliarte');
    });
  });

  describe('toolGuideBudgetRequest', () => {
    it('should return budget info', () => {
      const res = (service as any).toolGuideBudgetRequest('tazas', 10);
      expect(res).toContain('tazas');
    });
  });

  describe('toolCalculateQuote - Fixed Coupon', () => {
    it('should calculate quote with fixed coupon', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            ilike: jest.fn().mockReturnValue({
              limit: jest.fn().mockReturnValue({
                maybeSingle: jest
                  .fn()
                  .mockResolvedValue({ data: { name: 'Taza', price: 10 }, error: null }),
              }),
            }),
          }),
        }),
      };
      client.from.mockReturnValueOnce(client.from()).mockReturnValueOnce({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              or: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { discount_type: 'fixed', discount_value: 5 },
                  error: null,
                }),
              }),
            }),
          }),
        }),
      });
      supabase.getAdminClient.mockReturnValue(client);

      const res = await (service as any).toolCalculateQuote({
        items: [{ product_name: 'Taza', quantity: 2 }],
        coupon_code: 'FIX5',
      });
      expect(JSON.parse(res).total).toBe('15.00 EUR');
    });
  });

  describe('Error Paths', () => {
    it('should handle search products DB error', async () => {
      supabase.getAdminClient.mockReturnValue({
        from: () => ({
          select: () => ({
            or: () => ({ limit: () => Promise.resolve({ error: { message: 'DB Error' } }) }),
          }),
        }),
      });
      const res = await (service as any).toolSearchProducts('taza');
      expect(res).toContain('DB Error');
    });

    it('should handle get categories DB error', async () => {
      supabase.getAdminClient.mockReturnValue({
        from: () => ({
          select: () => ({ order: () => Promise.resolve({ error: { message: 'DB Error' } }) }),
        }),
      });
      const res = await (service as any).toolGetCategories();
      expect(res).toContain('DB Error');
    });

    it('should handle update status with no fields', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: { id: 'w1' }, error: null }),
            }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);
      const res = await (service as any).toolUpdateWorkEntryStatus({ work_entry_id: 'w1' });
      expect(res).toContain('No se especificaron campos');
    });

    it('should handle save client note find error', async () => {
      supabase.getAdminClient.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({ maybeSingle: () => Promise.resolve({ error: { message: 'DB Error' } }) }),
          }),
        }),
      });
      const res = await (service as any).toolSaveClientNote('w1', 'note');
      expect(res).toContain('DB Error');
    });

    it('should handle save client note update error', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: { id: 'w1' }, error: null }),
            }),
          }),
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: { message: 'Update Error' } }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);
      const res = await (service as any).toolSaveClientNote('w1', 'note');
      expect(res).toContain('Update Error');
    });

    it('should handle save client note not found', async () => {
      supabase.getAdminClient.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }),
          }),
        }),
      });
      const res = await (service as any).toolSaveClientNote('w1', 'note');
      expect(res).toContain('no encontrado');
    });

    it('should handle calculate quote with not found product', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            ilike: jest.fn().mockReturnValue({
              limit: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);
      const res = await (service as any).toolCalculateQuote({
        items: [{ product_name: 'Ghost', quantity: 1 }],
      });
      expect(res).toContain('No se encontraron');
    });

    it('should handle get order status error', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({ error: { message: 'DB Fail' } }),
              }),
            }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);
      const res = await (service as any).toolGetOrderStatus('o1', { user: { id: 'u1' } } as any);
      expect(res).toContain('DB Fail');
    });

    it('should handle create work entry error', async () => {
      supabase.getAdminClient.mockReturnValue({
        from: () => ({
          insert: () => ({
            select: () => ({
              single: () => Promise.resolve({ error: { message: 'Create Fail' } }),
            }),
          }),
        }),
      });
      const res = await (service as any).toolCreateWorkEntry({
        client_name: 'T',
        title: 'T',
        items: [],
        total_price: 10,
      });
      expect(res).toContain('Create Fail');
    });

    it('should handle update work entry find error', async () => {
      supabase.getAdminClient.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({ maybeSingle: () => Promise.resolve({ error: { message: 'Find Fail' } }) }),
          }),
        }),
      });
      const res = await (service as any).toolUpdateWorkEntryStatus({ work_entry_id: 'w1' });
      expect(res).toContain('Find Fail');
    });

    it('should handle update work entry save error', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: { id: 'w1' }, error: null }),
            }),
          }),
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: { message: 'Update Fail' } }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);
      const res = await (service as any).toolUpdateWorkEntryStatus({
        work_entry_id: 'w1',
        status: 'ready',
      });
      expect(res).toContain('Update Fail');
    });

    it('should handle create items error', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { id: 'w1' }, error: null }),
            }),
          }),
        }),
      };
      client.from.mockReturnValueOnce(client.from()).mockReturnValueOnce({
        insert: jest.fn().mockResolvedValue({ error: { message: 'Items Fail' } }),
      });
      supabase.getAdminClient.mockReturnValue(client);
      await (service as any).toolCreateWorkEntry({
        client_name: 'T',
        title: 'T',
        items: [{ product_name: 'P', quantity: 1, unit_price: 1 }],
        total_price: 1,
      });
      expect(loggerMock.error).toHaveBeenCalled();
    });

    it('should call all tools via executeTool to cover switch branches', async () => {
      const spySearch = jest.spyOn(service as any, 'toolSearchProducts').mockResolvedValue('{}');
      const spyCategories = jest.spyOn(service as any, 'toolGetCategories').mockResolvedValue('{}');
      const spyStatus = jest.spyOn(service as any, 'toolGetOrderStatus').mockResolvedValue('{}');
      const spyCoupons = jest.spyOn(service as any, 'toolGetActiveCoupons').mockResolvedValue('{}');
      const spyPortfolio = jest
        .spyOn(service as any, 'toolGetPortfolioItems')
        .mockResolvedValue('{}');
      const spyBlog = jest.spyOn(service as any, 'toolGetLatestBlogPosts').mockResolvedValue('{}');
      const spyEvents = jest.spyOn(service as any, 'toolGetSpecialEvents').mockResolvedValue('{}');
      const spyCreate = jest.spyOn(service as any, 'toolCreateWorkEntry').mockResolvedValue('{}');
      const spyUpdate = jest
        .spyOn(service as any, 'toolUpdateWorkEntryStatus')
        .mockResolvedValue('{}');
      const spyQuote = jest.spyOn(service as any, 'toolCalculateQuote').mockResolvedValue('{}');
      const spyNote = jest.spyOn(service as any, 'toolSaveClientNote').mockResolvedValue('{}');

      await service.executeTool('search_products', { query: 't' });
      await service.executeTool('get_categories', {});
      await service.executeTool('get_order_status', { order_id: '1' });
      await service.executeTool('get_active_coupons', {});
      await service.executeTool('get_portfolio_items', {});
      await service.executeTool('get_latest_blog_posts', {});
      await service.executeTool('get_special_events', {});
      await service.executeTool('guide_budget_request', {});
      await service.executeTool('create_work_entry', {});
      await service.executeTool('update_work_entry_status', {});
      await service.executeTool('calculate_quote', {});
      await service.executeTool('get_business_info', {});
      await service.executeTool('save_client_note', {});

      expect(spySearch).toHaveBeenCalled();
      expect(spyCategories).toHaveBeenCalled();
      expect(spyStatus).toHaveBeenCalled();
    });

    it('should append note to existing notes', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: { notes: 'Old note', client_name: 'Test' },
                error: null,
              }),
            }),
          }),
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: null }),
          }),
        }),
      };
      supabase.getAdminClient.mockReturnValue(client);

      const result = await (service as any).toolSaveClientNote('w1', 'New note');
      expect(result).toContain('guardada correctamente');
      expect(client.from).toHaveBeenCalledWith('work_entries');
    });
  });
});
