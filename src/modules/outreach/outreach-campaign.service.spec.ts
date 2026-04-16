import { Test, TestingModule } from '@nestjs/testing';
import { OutreachCampaignService } from './outreach-campaign.service';

describe('OutreachCampaignService', () => {
  let service: OutreachCampaignService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OutreachCampaignService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<OutreachCampaignService>(OutreachCampaignService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
