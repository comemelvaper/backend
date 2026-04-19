import { Test, type TestingModule } from '@nestjs/testing';
import { PdfService } from './pdf.service';
import { PuppeteerBrowserPoolService } from './services/puppeteer-browser-pool.service';

describe('PdfService', () => {
  let service: PdfService;

  beforeEach(async () => {
    const browserPoolMock: Partial<PuppeteerBrowserPoolService> = {
      acquirePage: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [PdfService, { provide: PuppeteerBrowserPoolService, useValue: browserPoolMock }],
    }).compile();

    service = module.get<PdfService>(PdfService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
