import { Test, TestingModule } from '@nestjs/testing';
import { CostProductsService } from './cost-products.service';

describe('CostProductsService', () => {
  let service: CostProductsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CostProductsService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<CostProductsService>(CostProductsService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
