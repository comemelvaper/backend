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

  beforeEach(async () => {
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
  });

  afterEach(async () => {
    await module.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should return all products', async () => {
    const products = await service.findAll();
    expect(products).toBeInstanceOf(Array);
    expect(products[0].name).toBe('Test');
  });
});
