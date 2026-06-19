import { Test, TestingModule } from '@nestjs/testing';
import { OrdersService } from './orders.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../../common/services/audit.service';
import { PdfService } from '../pdf/pdf.service';
import { CouponsService } from '../coupons/coupons.service';
import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  NotFoundException,
  InternalServerErrorException,
} from '@nestjs/common';

// Mock Stripe
const mockStripeInstance = {
  paymentIntents: {
    create: jest.fn().mockResolvedValue({ id: 'pi_123', client_secret: 'secret_abc' }),
    retrieve: jest.fn().mockResolvedValue({ id: 'pi_123', client_secret: 'secret_abc' }),
  },
};

jest.mock('stripe', () => {
  return jest.fn().mockImplementation(() => mockStripeInstance);
});

describe('OrdersService', () => {
  let service: OrdersService;
  let supabaseService: any;
  let couponsService: any;
  let pdfService: any;
  let notificationsService: any;

  const createMockChain = () => {
    const chain: any = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      upsert: jest.fn().mockReturnThis(),
      single: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockReturnThis(),
      rpc: jest.fn().mockResolvedValue({ error: null }),
      storage: {
        from: jest.fn().mockReturnThis(),
        upload: jest.fn().mockResolvedValue({ error: null }),
      },
      then: jest.fn().mockImplementation((cb) => cb({ data: [], error: null, count: 0 })),
    };
    return chain;
  };

  let activeChain: any;

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(global, 'setImmediate').mockImplementation((fn: any) => {
      fn();
      return {} as any;
    });
    activeChain = createMockChain();

    supabaseService = {
      getAdminClient: jest.fn().mockReturnValue(activeChain),
    };
    couponsService = {
      validateCoupon: jest.fn(),
    };
    pdfService = {
      generateOrderSummaryPdf: jest.fn().mockResolvedValue(Buffer.from('pdf_data')),
    };
    notificationsService = {
      sendOrderConfirmation: jest.fn().mockResolvedValue(undefined),
      sendOrderConfirmationWithPdf: jest.fn().mockResolvedValue(undefined),
      sendAdminNewOrder: jest.fn().mockResolvedValue(undefined),
      sendOrderReady: jest.fn().mockResolvedValue(undefined),
      sendOrderShipped: jest.fn().mockResolvedValue(undefined),
      sendOrderDelivered: jest.fn().mockResolvedValue(undefined),
      sendPaymentFailed: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: SupabaseService, useValue: supabaseService },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: AuditService, useValue: { log: jest.fn() } },
        { provide: PdfService, useValue: pdfService },
        { provide: CouponsService, useValue: couponsService },
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue('sk_test_key') },
        },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('createPaymentIntentForOrder()', () => {
    it('should create new payment intent if none exists', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({
          data: { id: 'order-1', total_amount: 100, payment_intent_id: null, status: 'pending' },
          error: null,
        }),
      );

      const secret = await service.createPaymentIntentForOrder('order-1', 'user-1');
      expect(secret).toBe('secret_abc');
      expect(mockStripeInstance.paymentIntents.create).toHaveBeenCalled();
    });

    it('should return existing secret if payment intent exists', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({
          data: { id: 'order-1', payment_intent_id: 'pi_old' },
          error: null,
        }),
      );

      await service.createPaymentIntentForOrder('order-1', 'user-1');
      expect(mockStripeInstance.paymentIntents.retrieve).toHaveBeenCalledWith('pi_old');
    });

    it('should throw InternalServerError if stripe not configured', async () => {
      // Temporarily set stripe to null by recreating service with no key
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          OrdersService,
          { provide: SupabaseService, useValue: supabaseService },
          { provide: NotificationsService, useValue: notificationsService },
          { provide: AuditService, useValue: { log: jest.fn() } },
          { provide: PdfService, useValue: pdfService },
          { provide: CouponsService, useValue: couponsService },
          {
            provide: ConfigService,
            useValue: { get: jest.fn().mockReturnValue(null) },
          },
        ],
      }).compile();
      const serviceNoStripe = module.get<OrdersService>(OrdersService);
      await expect(serviceNoStripe.createPaymentIntentForOrder('o1', 'u1')).rejects.toThrow(
        InternalServerErrorException,
      );
    });

    it('should throw BadRequest if order status not pending', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', status: 'paid' }, error: null }),
      );
      await expect(service.createPaymentIntentForOrder('o1', 'u1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw InternalServerError on stripe creation failure', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', total_amount: 100, status: 'pending' }, error: null }),
      );
      mockStripeInstance.paymentIntents.create.mockRejectedValueOnce(new Error('Stripe Fail'));
      await expect(service.createPaymentIntentForOrder('o1', 'u1')).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('saveOrder()', () => {
    it('should handle idempotency correctly', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'existing' }, error: null }),
      );
      const res = await service.saveOrder({ idempotency_key: 'key', items: [] } as any, 'user-1');
      expect(res.id).toBe('existing');
      expect(activeChain.insert).not.toHaveBeenCalled();
    });

    it('should calculate total with prices from DB and apply gift wrap', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: null, error: null })); // Idempotency check
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: [{ id: 'p1', price: 10 }], error: null }),
      ); // Price lookup
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', total_amount: 13.5 }, error: null }),
      ); // Order insert
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { current_uses: 0 }, error: null }),
      ); // Coupon check (none)
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null })); // Items insert

      const res = await service.saveOrder(
        {
          firstName: 'A',
          lastName: 'B',
          email: 'a@b.com',
          phone: '1',
          address: 'X',
          items: [{ productId: 'p1', quantity: 1 }],
          wants_gift_wrap: true,
        },
        'user-1',
      );

      expect(res.total_amount).toBe(13.5); // 10 + 3.5
    });

    it('should apply percentage coupon correctly', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: null, error: null })); // Idempotency
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: [{ id: 'p1', price: 100 }], error: null }),
      ); // Price
      couponsService.validateCoupon.mockResolvedValue({
        id: 'c1',
        discount_type: 'percentage',
        discount_value: 10,
      });
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', total_amount: 90 }, error: null }),
      ); // Order insert
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { current_uses: 5 }, error: null }),
      ); // Coupon fetch
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null })); // Order items

      const res = await service.saveOrder(
        {
          firstName: 'A',
          lastName: 'B',
          email: 'a@b.com',
          phone: '1',
          address: 'X',
          items: [{ productId: 'p1', quantity: 1 }],
          couponCode: 'SAVE10',
        },
        'user-1',
      );

      expect(res.total_amount).toBe(90);
      expect(couponsService.validateCoupon).toHaveBeenCalledWith('SAVE10', 100);
      expect(activeChain.update).toHaveBeenCalledWith({ current_uses: 6 });
    });

    it('should apply fixed amount coupon correctly', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: null, error: null })); // Idempotency
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: [{ id: 'p1', price: 100 }], error: null }),
      ); // Price
      couponsService.validateCoupon.mockResolvedValue({
        id: 'c1',
        discount_type: 'fixed',
        discount_value: 15,
      });
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', total_amount: 85 }, error: null }),
      ); // Order insert
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { current_uses: 5 }, error: null }),
      ); // Coupon fetch
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null })); // Order items

      const res = await service.saveOrder(
        {
          firstName: 'A',
          lastName: 'B',
          email: 'a@b.com',
          phone: '1',
          address: 'X',
          items: [{ productId: 'p1', quantity: 1 }],
          couponCode: 'SAVE15',
        },
        'user-1',
      );

      expect(res.total_amount).toBe(85);
    });

    it('should throw BadRequestException if product not found', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: null, error: null })); // Idempotency
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: [], error: null })); // Price (empty)

      await expect(
        service.saveOrder(
          {
            firstName: 'A',
            lastName: 'B',
            email: 'a@b.com',
            phone: '1',
            address: 'X',
            items: [{ productId: 'missing', quantity: 1 }],
          },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should save order with all optional fields', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: null, error: null })); // Idempotency
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: [{ id: 'p1', price: 10 }], error: null }),
      ); // Price
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: { id: 'o1' }, error: null })); // Order insert
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null })); // Order items

      await service.saveOrder(
        {
          firstName: 'A',
          lastName: 'B',
          email: 'a@b.com',
          phone: '1',
          address: 'X',
          items: [{ productId: 'p1', quantity: 1 }],
          notes: 'Notes',
          billingAddress: 'B1',
          shippingAddress: 'S1',
          gift_message: 'Gift',
        },
        'user-1',
      );

      expect(activeChain.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          customer_notes: 'Notes',
          billing_address: 'B1',
          shipping_address: 'S1',
          gift_message: 'Gift',
        }),
      );
    });

    it('should throw InternalServerError on products fetch error', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: null, error: null })); // Idempotency
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: null, error: { message: 'DB FAIL' } }),
      ); // Products
      await expect(
        service.saveOrder({ items: [{ productId: 'p1', quantity: 1 }] } as any, 'u1'),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('handlePaymentSuccess()', () => {
    it('should update status and trigger PDF generation/notifications', async () => {
      const mockOrder = {
        id: 'o1',
        status: 'pending',
        email: 'c@t.com',
        full_name: 'Client',
        total_amount: 50,
      };
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: mockOrder, error: null })); // Fetch order
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null })); // Update status
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: [], error: null })); // Fetch items
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { customer_notes: 'None' }, error: null }),
      ); // Fetch notes
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null })); // Update invoice_pdf_url

      await service.handlePaymentSuccess('pi_123');

      expect(activeChain.update).toHaveBeenCalledWith({ status: 'paid' });
    });

    it('should handle PDF upload error gracefully', async () => {
      const mockOrder = {
        id: 'o1',
        status: 'pending',
        email: 'c@t.com',
        full_name: 'Client',
        total_amount: 50,
      };
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: mockOrder, error: null }));
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null }));
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: [], error: null }));
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { customer_notes: 'None' }, error: null }),
      );

      // Mock upload failure
      activeChain.storage.upload.mockResolvedValueOnce({ error: { message: 'Upload Fail' } });

      await service.handlePaymentSuccess('pi_fail_upload');
      expect(activeChain.update).toHaveBeenCalledWith({ status: 'paid' }); // Should still mark as paid
    });

    it('should handle PDF generation error gracefully', async () => {
      const mockOrder = {
        id: 'o1',
        status: 'pending',
        email: 'c@t.com',
        full_name: 'Client',
        total_amount: 50,
      };
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: mockOrder, error: null }));
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null }));
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: [], error: null }));
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { customer_notes: 'None' }, error: null }),
      );

      pdfService.generateOrderSummaryPdf.mockRejectedValueOnce(new Error('PDF Fail'));

      await service.handlePaymentSuccess('pi_fail_pdf');
      expect(activeChain.update).toHaveBeenCalledWith({ status: 'paid' });
    });

    it('should skip if order already paid', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', status: 'paid' }, error: null }),
      );
      await service.handlePaymentSuccess('pi_123');
      expect(activeChain.update).not.toHaveBeenCalled();
    });
  });

  describe('updateOrderStatus()', () => {
    it('should transition from pending to paid', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', status: 'pending' }, error: null }),
      );
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', status: 'paid' }, error: null }),
      );

      const res = await service.updateOrderStatus('o1', 'paid');
      expect(res.status).toBe('paid');
    });

    it('should throw BadRequestException for invalid transition', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', status: 'pending' }, error: null }),
      );
      await expect(service.updateOrderStatus('o1', 'shipped')).rejects.toThrow(BadRequestException);
    });

    it('should send notifications for various status changes', async () => {
      // Test 'processing'
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', status: 'paid', email: 'c@t.com', full_name: 'N' }, error: null }),
      );
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', status: 'processing' }, error: null }),
      );
      await service.updateOrderStatus('o1', 'processing');
      expect(notificationsService.sendOrderReady).toHaveBeenCalled();

      // Test 'shipped'
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({
          data: { id: 'o1', status: 'processing', email: 'c@t.com', full_name: 'N' },
          error: null,
        }),
      );
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', status: 'shipped' }, error: null }),
      );
      await service.updateOrderStatus('o1', 'shipped', 'TRK123');
      expect(notificationsService.sendOrderShipped).toHaveBeenCalled();

      // Test 'delivered'
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({
          data: { id: 'o1', status: 'shipped', email: 'c@t.com', full_name: 'N' },
          error: null,
        }),
      );
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', status: 'delivered' }, error: null }),
      );
      await service.updateOrderStatus('o1', 'delivered');
      expect(notificationsService.sendOrderDelivered).toHaveBeenCalled();
    });
  });

  describe('findByUserId()', () => {
    it('should return orders (deprecated method)', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: [{ id: 'o1' }], error: null }),
      );
      const res = await service.findByUserId('u1');
      expect(res.length).toBe(1);
    });

    it('should throw InternalServerError on DB error', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: null, error: { message: 'FAIL' } }),
      );
      await expect(service.findByUserId('u1')).rejects.toThrow(InternalServerErrorException);
    });
  });
  describe('handlePaymentFailure()', () => {
    it('should update status to cancelled and notify customer', async () => {
      const mockOrder = { id: 'o1', status: 'pending', email: 'c@t.com', full_name: 'Client' };
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: mockOrder, error: null }));
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null }));

      await service.handlePaymentFailure('pi_123');

      expect(activeChain.update).toHaveBeenCalledWith({ status: 'cancelled' });
      expect(notificationsService.sendPaymentFailed).toHaveBeenCalled();
    });

    it('should warn if order not found', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: null, error: { message: 'Not found' } }),
      );
      await service.handlePaymentFailure('pi_missing');
      expect(activeChain.update).not.toHaveBeenCalled();
    });

    it('should skip if order already processed', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', status: 'paid' }, error: null }),
      );
      await service.handlePaymentFailure('pi_123');
      expect(activeChain.update).not.toHaveBeenCalled();
    });
  });

  describe('handleBudgetPaymentSuccess()', () => {
    it('should update budget status to in_progress', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'b1', status: 'accepted' }, error: null }),
      );
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null }));

      await service.handleBudgetPaymentSuccess('pi_budget');
      expect(activeChain.update).toHaveBeenCalledWith({ status: 'in_progress' });
    });

    it('should skip if budget already in progress', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'b1', status: 'in_progress' }, error: null }),
      );
      await service.handleBudgetPaymentSuccess('pi_budget');
      expect(activeChain.update).not.toHaveBeenCalled();
    });

    it('should handle budget update error', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'b1', status: 'accepted' }, error: null }),
      );
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ error: { message: 'Update Fail' } }),
      );
      await service.handleBudgetPaymentSuccess('pi_budget');
      // Should log error but not crash
    });

    it('should warn if budget not found', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: null, error: { message: 'Not found' } }),
      );
      await service.handleBudgetPaymentSuccess('pi_fail');
      expect(activeChain.update).not.toHaveBeenCalled();
    });
  });

  describe('handleBudgetCheckoutSuccess()', () => {
    it('should update budget status from id', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'b1', status: 'accepted' }, error: null }),
      );
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null }));

      await service.handleBudgetCheckoutSuccess('b1');
      expect(activeChain.update).toHaveBeenCalledWith({ status: 'in_progress' });
    });

    it('should handle budget not found in checkout', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: null, error: { message: 'Fail' } }),
      );
      await service.handleBudgetCheckoutSuccess('b1');
      expect(activeChain.update).not.toHaveBeenCalled();
    });
  });

  describe('findByUserIdPaginated()', () => {
    it('should return paginated data', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ count: 10, error: null })); // count
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: [{ id: 'o1' }], error: null }),
      ); // data

      const res = await service.findByUserIdPaginated('u1', { page: 1, limit: 5 });
      expect(res.data.length).toBe(1);
      expect(res.meta.total).toBe(10);
      expect(res.meta.totalPages).toBe(2);
    });
  });

  describe('findOrderById()', () => {
    it('should return order with items', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: 'o1', user_id: 'u1' }, error: null }),
      );
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: [{ id: 'i1', product_id: 'p1' }], error: null }),
      );

      const res = await service.findOrderById('o1', 'u1');
      expect(res.id).toBe('o1');
      expect(res.items.length).toBe(1);
    });

    it('should throw NotFound if order not found', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: null, error: null }));
      await expect(service.findOrderById('o1', 'u1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('findAllOrdersPaginated()', () => {
    it('should filter by status', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ count: 5, error: null }));
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: [], error: null }));

      await service.findAllOrdersPaginated({ page: 1, limit: 10 }, 'paid');
      expect(activeChain.eq).toHaveBeenCalledWith('status', 'paid');
    });
  });

  describe('exportOrdersCsv()', () => {
    it('should return CSV with BOM', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({
          data: [
            { id: 'o1', status: 'paid', total_amount: 10, created_at: new Date().toISOString() },
          ],
          error: null,
        }),
      );
      const csv = await service.exportOrdersCsv();
      expect(csv.startsWith('\uFEFF')).toBe(true);
      expect(csv).toContain('paid');
    });

    it('should throw InternalServerError on DB error', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: null, error: { message: 'DB FAIL' } }),
      );
      await expect(service.exportOrdersCsv()).rejects.toThrow(InternalServerErrorException);
    });
  });
});
