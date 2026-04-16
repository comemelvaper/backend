import { Test, TestingModule } from '@nestjs/testing';
import { PdfService } from './pdf.service';

describe('PdfService', () => {
  let service: PdfService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PdfService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<PdfService>(PdfService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
