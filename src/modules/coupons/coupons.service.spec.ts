import { Test, TestingModule } from '@nestjs/testing';
import { CouponsService } from './coupons.service';

describe('CouponsService', () => {
  let service: CouponsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CouponsService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<CouponsService>(CouponsService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
