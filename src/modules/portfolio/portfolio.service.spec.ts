import { Test, TestingModule } from '@nestjs/testing';
import { PortfolioService } from './portfolio.service';

describe('PortfolioService', () => {
  let service: PortfolioService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PortfolioService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<PortfolioService>(PortfolioService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
