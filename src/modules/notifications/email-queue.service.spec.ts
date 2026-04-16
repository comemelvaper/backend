import { Test, TestingModule } from '@nestjs/testing';
import { EmailQueueService } from './email-queue.service';

describe('EmailQueueService', () => {
  let service: EmailQueueService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailQueueService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<EmailQueueService>(EmailQueueService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
