import { Test, TestingModule } from '@nestjs/testing';
import { OutreachCompaniesService } from './outreach-companies.service';

describe('OutreachCompaniesService', () => {
  let service: OutreachCompaniesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OutreachCompaniesService,
        // TODO: mock dependencies
      ],
    }).compile();

    // service = module.get<OutreachCompaniesService>(OutreachCompaniesService);
  });

  it.skip('should be defined', () => {
    // expect(service).toBeDefined();
  });
});
