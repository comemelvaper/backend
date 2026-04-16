import { Test, TestingModule } from '@nestjs/testing';
import { SocialSyncService } from './social-sync.service';

describe('SocialSyncService', () => {
  let service: SocialSyncService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SocialSyncService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<SocialSyncService>(SocialSyncService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
