import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrdersService } from './orders.service';
import type { CreateOrderDto } from './dto/create-order.dto';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { AuditService } from '../../common/services/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PdfService } from '../pdf/pdf.service';
import { CouponsService } from '../coupons/coupons.service';

describe('OrdersService', () => {
  let service: OrdersService;
  let module: TestingModule;
  let mockSupabaseService: Record<string, jest.Mock>;
  let mockAudit: Record<string, jest.Mock>;
  let mockNotifications: Record<string, jest.Mock>;
  let mockPdfService: Record<string, jest.Mock>;
  let mockCouponsService: Record<string, jest.Mock>;

  const buildMockClient = (): Record<string, jest.Mock | object> => {
    const chain: Record<string, jest.Mock | object> = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockResolvedValue({ data: [], error: null }),
      single: jest.fn().mockResolvedValue({ data: null, error: null }),
      maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      rpc: jest.fn().mockResolvedValue({ error: null }),
      storage: {
        from: jest.fn().mockReturnValue({
          upload: jest.fn().mockResolvedValue({ error: null }),
          getPublicUrl: jest.fn().mockReturnValue({
            data: { publicUrl: 'https://storage.test/file.pdf' },
          }),
        }),
      },
    };
    return chain;
  };

  beforeEach(async () => {
    mockSupabaseService = {
      getClient: jest.fn(),
      getAdminClient: jest.fn().mockReturnValue(buildMockClient()),
    };

    mockAudit = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    mockNotifications = {
      sendOrderConfirmation: jest.fn().mockResolvedValue(undefined),
      sendOrderConfirmationWithPdf: jest.fn().mockResolvedValue(undefined),
      sendOrderReady: jest.fn().mockResolvedValue(undefined),
      sendOrderShipped: jest.fn().mockResolvedValue(undefined),
      sendOrderDelivered: jest.fn().mockResolvedValue(undefined),
      sendAdminNotification: jest.fn().mockResolvedValue(undefined),
      sendAdminNewOrder: jest.fn().mockResolvedValue(undefined),
      sendPaymentFailed: jest.fn().mockResolvedValue(undefined),
    };

    mockPdfService = {
      generateOrderSummaryPdf: jest.fn().mockResolvedValue(Buffer.from('pdf')),
    };

    mockCouponsService = {
      validateCoupon: jest.fn(),
    };

    module = await Test.createTestingModule({
      providers: [
        OrdersService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockImplementation((key: string) => {
              if (key === 'STRIPE_SECRET_KEY') return null; // disabled
              return null;
            }),
          },
        },
        { provide: SupabaseService, useValue: mockSupabaseService },
        { provide: AuditService, useValue: mockAudit },
        { provide: NotificationsService, useValue: mockNotifications },
        { provide: PdfService, useValue: mockPdfService },
        { provide: CouponsService, useValue: mockCouponsService },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
  });

  afterEach(async () => {
    await module.close();
  });

  it('deberia estar definido', () => {
    expect(service).toBeDefined();
  });

  // ─── saveOrder ───────────────────────────────────────────────────────────

  describe('saveOrder()', () => {
    it('deberia guardar una orden con precios del servidor', async () => {
      const mockOrder = {
        id: 'order-1',
        user_id: 'user-1',
        total_amount: 30,
        status: 'pending',
        created_at: new Date().toISOString(),
      };

      const client = {
        from: jest.fn().mockImplementation((table: string) => {
          if (table === 'products') {
            return {
              select: jest.fn().mockReturnValue({
                in: jest.fn().mockResolvedValue({
                  data: [
                    { id: 'prod-1', price: 15 },
                    { id: 'prod-2', price: 15 },
                  ],
                  error: null,
                }),
              }),
            };
          }
          if (table === 'orders') {
            return {
              // idempotency check chain: .select().eq().eq().maybeSingle()
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  eq: jest.fn().mockReturnValue({
                    maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
                  }),
                }),
              }),
              insert: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnValue({
                  single: jest.fn().mockResolvedValue({ data: mockOrder, error: null }),
                }),
              }),
            };
          }
          // order_items
          return {
            insert: jest.fn().mockResolvedValue({ error: null }),
          };
        }),
        rpc: jest.fn().mockResolvedValue({ error: null }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      const dto = {
        firstName: 'Juan',
        lastName: 'Perez',
        email: 'juan@test.com',
        phone: '+34666777888',
        address: 'Calle 1',
        items: [
          { productId: 'prod-1', quantity: 1 },
          { productId: 'prod-2', quantity: 1 },
        ],
      };

      const result = await service.saveOrder(dto as unknown as CreateOrderDto, 'user-1');

      expect(result).toBeDefined();
      expect(result.id).toBe('order-1');
    });

    it('deberia aplicar cupon de descuento porcentual', async () => {
      const mockOrder = {
        id: 'order-1',
        user_id: 'user-1',
        total_amount: 27,
        discount_amount: 3,
        status: 'pending',
        created_at: new Date().toISOString(),
      };

      const client = {
        from: jest.fn().mockImplementation((table: string) => {
          if (table === 'products') {
            return {
              select: jest.fn().mockReturnValue({
                in: jest.fn().mockResolvedValue({
                  data: [{ id: 'prod-1', price: 30 }],
                  error: null,
                }),
              }),
            };
          }
          if (table === 'orders') {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  eq: jest.fn().mockReturnValue({
                    maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
                  }),
                }),
              }),
              insert: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnValue({
                  single: jest.fn().mockResolvedValue({ data: mockOrder, error: null }),
                }),
              }),
            };
          }
          if (table === 'coupons') {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  single: jest.fn().mockResolvedValue({
                    data: { current_uses: 0 },
                    error: null,
                  }),
                }),
              }),
              update: jest.fn().mockReturnValue({
                eq: jest.fn().mockResolvedValue({ error: null }),
              }),
            };
          }
          // order_items
          return {
            insert: jest.fn().mockResolvedValue({ error: null }),
          };
        }),
        rpc: jest.fn().mockResolvedValue({ error: null }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      mockCouponsService.validateCoupon.mockResolvedValue({
        id: 'coupon-1',
        discount_type: 'percentage',
        discount_value: 10,
      });

      const dto = {
        firstName: 'Juan',
        lastName: 'Perez',
        email: 'juan@test.com',
        phone: '+34666777888',
        address: 'Calle 1',
        couponCode: 'DESCUENTO10',
        items: [{ productId: 'prod-1', quantity: 1 }],
      };

      const result = await service.saveOrder(dto as unknown as CreateOrderDto, 'user-1');

      expect(result).toBeDefined();
      expect(mockCouponsService.validateCoupon).toHaveBeenCalledWith('DESCUENTO10', 30);
    });

    it('deberia lanzar BadRequestException cuando un producto no existe', async () => {
      const client = {
        from: jest.fn().mockImplementation((table: string) => {
          if (table === 'orders') {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  eq: jest.fn().mockReturnValue({
                    maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
                  }),
                }),
              }),
            };
          }
          // products
          return {
            select: jest.fn().mockReturnValue({
              in: jest.fn().mockResolvedValue({ data: [], error: null }),
            }),
          };
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      const dto = {
        firstName: 'Juan',
        lastName: 'Perez',
        email: 'juan@test.com',
        phone: '+34666777888',
        address: 'Calle 1',
        items: [{ productId: 'nonexistent', quantity: 1 }],
      };

      await expect(service.saveOrder(dto as unknown as CreateOrderDto, 'user-1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ─── updateOrderStatus ───────────────────────────────────────────────────

  describe('updateOrderStatus()', () => {
    it('deberia actualizar de pending a paid correctamente', async () => {
      const mockUpdated = {
        id: 'order-1',
        status: 'paid',
        email: 'test@test.com',
        full_name: 'Juan',
        created_at: new Date().toISOString(),
      };

      let fromCallIndex = 0;
      const client = {
        from: jest.fn().mockImplementation(() => {
          fromCallIndex++;
          if (fromCallIndex === 1) {
            // Fetch current order
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  single: jest.fn().mockResolvedValue({
                    data: {
                      id: 'order-1',
                      status: 'pending',
                      email: 'test@test.com',
                      full_name: 'Juan',
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          // Update
          return {
            update: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnValue({
                  single: jest.fn().mockResolvedValue({
                    data: mockUpdated,
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      const result = await service.updateOrderStatus('order-1', 'paid');

      expect(result).toBeDefined();
      expect(mockAudit.log).toHaveBeenCalledWith(
        'admin',
        'order_status_paid',
        'orders',
        'order-1',
        expect.objectContaining({ status: 'pending' }),
        expect.objectContaining({ status: 'paid' }),
      );
    });

    it('deberia rechazar transiciones invalidas', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: { id: 'order-1', status: 'pending' },
                error: null,
              }),
            }),
          }),
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      // pending → shipped is not valid
      await expect(service.updateOrderStatus('order-1', 'shipped')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('deberia lanzar NotFoundException cuando la orden no existe', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: null,
                error: { message: 'Not found' },
              }),
            }),
          }),
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await expect(service.updateOrderStatus('nonexistent', 'paid')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('deberia enviar email de envio cuando cambia a shipped', async () => {
      let fromCallIndex = 0;
      const client = {
        from: jest.fn().mockImplementation(() => {
          fromCallIndex++;
          if (fromCallIndex === 1) {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  single: jest.fn().mockResolvedValue({
                    data: {
                      id: 'order-1',
                      status: 'processing',
                      email: 'test@test.com',
                      full_name: 'Juan',
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          return {
            update: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnValue({
                  single: jest.fn().mockResolvedValue({
                    data: {
                      id: 'order-1',
                      status: 'shipped',
                      email: 'test@test.com',
                      full_name: 'Juan',
                      tracking_number: 'TRACK-123',
                      created_at: new Date().toISOString(),
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await service.updateOrderStatus('order-1', 'shipped', 'TRACK-123');

      expect(mockNotifications.sendOrderShipped).toHaveBeenCalledWith(
        'test@test.com',
        'Juan',
        'order-1',
        'TRACK-123',
      );
    });
  });

  // ─── handlePaymentSuccess ────────────────────────────────────────────────

  describe('handlePaymentSuccess()', () => {
    it('deberia actualizar orden de pending a paid', async () => {
      const updateMock = jest.fn().mockReturnValue({
        eq: jest.fn().mockResolvedValue({ error: null }),
      });

      let fromCallIndex = 0;
      const client = {
        from: jest.fn().mockImplementation(() => {
          fromCallIndex++;
          if (fromCallIndex === 1) {
            // Fetch order by payment_intent_id
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  single: jest.fn().mockResolvedValue({
                    data: {
                      id: 'order-1',
                      status: 'pending',
                      email: 'test@test.com',
                      full_name: 'Juan',
                      total_amount: 50,
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (fromCallIndex === 2) {
            // Update order status
            return { update: updateMock };
          }
          // Fetch items, order notes, etc.
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
          };
        }),
        storage: {
          from: jest.fn().mockReturnValue({
            upload: jest.fn().mockResolvedValue({ error: null }),
            getPublicUrl: jest.fn().mockReturnValue({
              data: { publicUrl: 'https://test.com/invoice.pdf' },
            }),
          }),
        },
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await service.handlePaymentSuccess('pi_test_123');

      expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'paid' }));
    });

    it('deberia ser idempotente — no actualizar si ya esta paid', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: { id: 'order-1', status: 'paid' },
                error: null,
              }),
            }),
          }),
          update: jest.fn(),
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await service.handlePaymentSuccess('pi_test_123');

      // update should NOT have been called
      expect(client.from().update).not.toHaveBeenCalled();
    });

    it('deberia no fallar cuando no se encuentra la orden', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: null,
                error: { message: 'Not found' },
              }),
            }),
          }),
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      // Should not throw
      await expect(service.handlePaymentSuccess('pi_nonexistent')).resolves.toBeUndefined();
    });
  });

  // ─── handlePaymentFailure ────────────────────────────────────────────────

  describe('handlePaymentFailure()', () => {
    it('deberia cancelar la orden cuando el pago falla', async () => {
      const updateMock = jest.fn().mockReturnValue({
        eq: jest.fn().mockResolvedValue({ error: null }),
      });

      let fromCallIndex = 0;
      const client = {
        from: jest.fn().mockImplementation(() => {
          fromCallIndex++;
          if (fromCallIndex === 1) {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  single: jest.fn().mockResolvedValue({
                    data: { id: 'order-1', status: 'pending' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          return { update: updateMock };
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await service.handlePaymentFailure('pi_failed');

      expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'cancelled' }));
    });

    it('deberia no actualizar si la orden no esta en pending', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: { id: 'order-1', status: 'paid' },
                error: null,
              }),
            }),
          }),
          update: jest.fn(),
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await service.handlePaymentFailure('pi_test');

      expect(client.from().update).not.toHaveBeenCalled();
    });
  });
});
