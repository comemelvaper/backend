import { Test, TestingModule } from '@nestjs/testing';
import { InvoicesService } from './invoices.service';

describe('InvoicesService', () => {
  let service: InvoicesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvoicesService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<InvoicesService>(InvoicesService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
