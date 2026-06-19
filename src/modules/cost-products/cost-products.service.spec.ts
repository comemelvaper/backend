import { Test, TestingModule } from '@nestjs/testing';
import { CostProductsService } from './cost-products.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('CostProductsService', () => {
  let service: CostProductsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CostProductsService,
        {
          provide: SupabaseService,
          useValue: {
            getAdminClient: jest.fn().mockReturnValue({
              from: jest.fn().mockReturnThis(),
              select: jest.fn().mockReturnThis(),
              insert: jest.fn().mockReturnThis(),
              update: jest.fn().mockReturnThis(),
              delete: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              order: jest.fn().mockReturnThis(),
              single: jest.fn().mockReturnThis(),
            }),
          },
        },
      ],
    }).compile();

    service = module.get<CostProductsService>(CostProductsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
