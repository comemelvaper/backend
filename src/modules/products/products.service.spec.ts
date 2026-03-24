/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Test, TestingModule } from '@nestjs/testing';
import { ProductsService } from './products.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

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

  async function setup(): Promise<void> {
    module = await Test.createTestingModule({
      providers: [
        ProductsService,
        {
          provide: SupabaseService,
          useValue: { getClient: () => mockSupabaseClient },
        },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  }

  async function teardown(): Promise<void> {
    await module.close();
  }

  beforeEach(() => setup());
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
});
