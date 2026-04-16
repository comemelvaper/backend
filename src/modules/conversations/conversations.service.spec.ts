import { Test, TestingModule } from '@nestjs/testing';
import { ConversationsService } from './conversations.service';

describe('ConversationsService', () => {
  let service: ConversationsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConversationsService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<ConversationsService>(ConversationsService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
