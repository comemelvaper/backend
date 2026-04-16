import { Test, TestingModule } from '@nestjs/testing';
import { StructuredLoggerService } from './logger.service';

describe('StructuredLoggerService', () => {
  let service: StructuredLoggerService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StructuredLoggerService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<StructuredLoggerService>(StructuredLoggerService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
