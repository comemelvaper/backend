import { Test, TestingModule } from '@nestjs/testing';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  let service: NotificationsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<NotificationsService>(NotificationsService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
