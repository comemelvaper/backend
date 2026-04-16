import { Test, TestingModule } from '@nestjs/testing';
import { AiSessionService } from './ai-session.service';

describe('AiSessionService', () => {
  let service: AiSessionService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiSessionService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<AiSessionService>(AiSessionService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
