import { Test, TestingModule } from '@nestjs/testing';
import { SiteConfigService } from './site-config.service';

describe('SiteConfigService', () => {
  let service: SiteConfigService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SiteConfigService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<SiteConfigService>(SiteConfigService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
