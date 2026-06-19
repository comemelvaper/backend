import { Test, TestingModule } from '@nestjs/testing';
import { StockRecoveryService } from './stock-recovery.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { AuditService } from '../../common/services/audit.service';

describe('StockRecoveryService', () => {
  let service: StockRecoveryService;
  let supabaseService: any;
  let auditService: any;
  let activeChain: any;

  function createMockChain() {
    const chain: any = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      lt: jest.fn().mockReturnThis(),
      rpc: jest.fn().mockReturnThis(),
      then: jest.fn(),
    };
    chain.then.mockImplementation((cb: any) => cb({ data: [], error: null }));
    return chain;
  }

  beforeEach(async () => {
    activeChain = createMockChain();
    supabaseService = {
      getAdminClient: jest.fn().mockReturnValue(activeChain),
    };
    auditService = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StockRecoveryService,
        { provide: SupabaseService, useValue: supabaseService },
        { provide: AuditService, useValue: auditService },
      ],
    }).compile();

    service = module.get<StockRecoveryService>(StockRecoveryService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('handleStockRecovery()', () => {
    it('should process abandoned orders', async () => {
      // 1. Mock abandoned orders list
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({
          data: [{ id: 'o1' }, { id: 'o2' }],
          error: null,
        }),
      );

      // 2. Mock items for o1
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({
          data: [{ product_id: 'p1', quantity: 2 }],
          error: null,
        }),
      );
      // 3. Mock rpc for p1
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null }));
      // 4. Mock update order o1
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null }));

      // 5. Mock items for o2
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({
          data: [{ product_id: 'p2', quantity: 1 }],
          error: null,
        }),
      );
      // 6. Mock rpc for p2
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null }));
      // 7. Mock update order o2
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null }));

      await service.handleStockRecovery();

      expect(activeChain.from).toHaveBeenCalledWith('orders');
      expect(activeChain.lt).toHaveBeenCalled();
      expect(activeChain.rpc).toHaveBeenCalledTimes(2);
      expect(auditService.log).toHaveBeenCalledTimes(2);
    });

    it('should log error if fetch fails', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: null, error: { message: 'Fetch fail' } }),
      );
      await service.handleStockRecovery();
      expect(activeChain.rpc).not.toHaveBeenCalled();
    });

    it('should skip if no abandoned orders found', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: [], error: null }));
      await service.handleStockRecovery();
      expect(activeChain.rpc).not.toHaveBeenCalled();
    });

    it('should continue if one order recovery fails', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: [{ id: 'fail' }, { id: 'ok' }], error: null }),
      );

      // Mock failure for 'fail'
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: null, error: { message: 'Items fail' } }),
      );

      // Mock success for 'ok'
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: [{ product_id: 'p1', quantity: 1 }], error: null }),
      );
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null }));
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null }));

      await service.handleStockRecovery();
      expect(activeChain.rpc).toHaveBeenCalledTimes(1);
    });

    it('should handle non-Error catch branch', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: [{ id: 'fail-string' }], error: null }),
      );
      // Mock throwing a string instead of Error
      activeChain.then.mockImplementationOnce((cb: any) => {
        throw 'String Error';
      });

      await service.handleStockRecovery();
      // Should log the string error and finish
    });
  });

  describe('recoverStockForOrder()', () => {
    it('should throw if items fetch fails', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: null, error: { message: 'DB Fail' } }),
      );
      await expect((service as any).recoverStockForOrder('o1')).rejects.toThrow(
        'Error obteniendo items',
      );
    });

    it('should throw if update status fails', async () => {
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: [{ product_id: 'p1', quantity: 1 }], error: null }),
      );
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null })); // RPC
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ error: { message: 'Update Fail' } }),
      ); // Update status

      await expect((service as any).recoverStockForOrder('o1')).rejects.toThrow(
        'Error cancelando pedido',
      );
    });
  });
});
