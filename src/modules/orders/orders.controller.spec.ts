import { Test, TestingModule } from '@nestjs/testing';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SupabaseAuthGuard, AdminGuard, SoftAuthGuard } from '../auth/guards/auth.guard';
import { NotFoundException } from '@nestjs/common';

describe('OrdersController', () => {
  let controller: OrdersController;
  let service: any;
  let notifications: any;

  beforeEach(async () => {
    service = {
      findAllOrdersPaginated: jest.fn().mockResolvedValue({ data: [], meta: {} }),
      findByUserIdPaginated: jest.fn().mockResolvedValue({ data: [], meta: {} }),
      findOrderById: jest.fn().mockResolvedValue({ id: 'o1', total_amount: 100 }),
      saveOrder: jest.fn().mockResolvedValue({ id: 'o1' }),
      createPaymentIntentForOrder: jest.fn().mockResolvedValue('secret_123'),
      exportOrdersCsv: jest.fn().mockResolvedValue('c1,c2\nv1,v2'),
      updateOrderStatus: jest.fn().mockResolvedValue({ id: 'o1', status: 'shipped' }),
    };
    notifications = {
      sendDisputeEmail: jest.fn().mockResolvedValue(null),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [OrdersController],
      providers: [
        { provide: OrdersService, useValue: service },
        { provide: NotificationsService, useValue: notifications },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(AdminGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(SoftAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<OrdersController>(OrdersController);
  });

  it('getAllOrders should call service', async () => {
    await controller.getAllOrders({ page: 1, limit: 10 });
    expect(service.findAllOrdersPaginated).toHaveBeenCalled();
  });

  it('getMyOrders should call service with user id', async () => {
    const req = { user: { id: 'u1' } } as any;
    await controller.getMyOrders({ page: 1, limit: 10 }, req);
    expect(service.findByUserIdPaginated).toHaveBeenCalledWith('u1', expect.any(Object));
  });

  it('getOrder should call service', async () => {
    const req = { user: { id: 'u1' } } as any;
    const res = await controller.getOrder('o1', req);
    expect(res.id).toBe('o1');
    expect(service.findOrderById).toHaveBeenCalledWith('o1', 'u1');
  });

  it('create should call service', async () => {
    const req = { user: { id: 'u1' } } as any;
    const res = await controller.create({ items: [] } as any, req);
    expect(res.id).toBe('o1');
  });

  it('createIntent should return clientSecret', async () => {
    const req = { user: { id: 'u1' } } as any;
    const res = await controller.createIntent({ orderId: 'o1' }, req);
    expect(res.clientSecret).toBe('secret_123');
  });

  it('reportDispute should send email', async () => {
    const req = { user: { id: 'u1' } } as any;
    await controller.reportDispute('o1', { reason: 'broken', description: 'it broke' }, req);
    expect(notifications.sendDisputeEmail).toHaveBeenCalled();
  });

  it('exportOrdersCsv should set headers and send content', async () => {
    const res = { setHeader: jest.fn(), send: jest.fn() } as any;
    await controller.exportOrdersCsv(res);
    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/csv; charset=utf-8');
    expect(res.send).toHaveBeenCalledWith('c1,c2\nv1,v2');
  });

  it('updateStatus should call service', async () => {
    const res = await controller.updateStatus('o1', { status: 'shipped' } as any);
    expect(res.id).toBe('o1');
    expect(service.updateOrderStatus).toHaveBeenCalledWith('o1', 'shipped', undefined);
  });
});
