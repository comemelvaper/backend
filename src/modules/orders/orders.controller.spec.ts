import { Test, TestingModule } from '@nestjs/testing';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { AuthService } from '../auth/auth.service';

describe('OrdersController', () => {
  let controller: OrdersController;

  const mockOrdersService = {
    findAllOrdersPaginated: jest.fn(),
    findByUserIdPaginated: jest.fn(),
    findOrderById: jest.fn(),
    saveOrder: jest.fn(),
    createPaymentIntentForOrder: jest.fn(),
    updateOrderStatus: jest.fn(),
  };

  const mockAuthService = {
    validateSession: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [OrdersController],
      providers: [
        {
          provide: OrdersService,
          useValue: mockOrdersService,
        },
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
      ],
    }).compile();

    controller = module.get<OrdersController>(OrdersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
