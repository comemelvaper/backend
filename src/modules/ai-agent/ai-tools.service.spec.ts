import { Test, TestingModule } from '@nestjs/testing';
import { AiToolsService } from './ai-tools.service';

describe('AiToolsService', () => {
  let service: AiToolsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiToolsService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<AiToolsService>(AiToolsService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
