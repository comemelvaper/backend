import { Test, TestingModule } from '@nestjs/testing';
import { OutreachService } from './outreach.service';
import { OutreachCompaniesService } from './outreach-companies.service';
import { OutreachCampaignService } from './outreach-campaign.service';
import { Subject } from 'rxjs';

describe('OutreachService', () => {
  let service: OutreachService;
  let companiesService: OutreachCompaniesService;
  let campaignsService: OutreachCampaignService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OutreachService,
        {
          provide: OutreachCompaniesService,
          useValue: {
            getCompanies: jest.fn().mockResolvedValue({ data: [], meta: {} }),
            importCompanies: jest.fn().mockResolvedValue({ imported: 5 }),
            deleteCompany: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: OutreachCampaignService,
          useValue: {
            getCampaigns: jest.fn().mockResolvedValue({ data: [], meta: {} }),
            getCampaignLogs: jest.fn().mockResolvedValue([]),
            getOrCreateStream: jest.fn().mockReturnValue(new Subject()),
            launchCampaign: jest.fn().mockResolvedValue({ id: 'c1' }),
          },
        },
      ],
    }).compile();

    service = module.get<OutreachService>(OutreachService);
    companiesService = module.get<OutreachCompaniesService>(OutreachCompaniesService);
    campaignsService = module.get<OutreachCampaignService>(OutreachCampaignService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('getCompanies should delegate to companies service', async () => {
    const filter = { page: 1 };
    await service.getCompanies(filter);
    expect(companiesService.getCompanies).toHaveBeenCalledWith(filter);
  });

  it('importCompanies should delegate to companies service', async () => {
    const dto = { companies: [] };
    await service.importCompanies(dto);
    expect(companiesService.importCompanies).toHaveBeenCalledWith(dto);
  });

  it('deleteCompany should delegate to companies service', async () => {
    await service.deleteCompany('1');
    expect(companiesService.deleteCompany).toHaveBeenCalledWith('1');
  });

  it('getCampaigns should delegate to campaigns service', async () => {
    const filter = { page: 1 };
    await service.getCampaigns(filter);
    expect(campaignsService.getCampaigns).toHaveBeenCalledWith(filter);
  });

  it('getCampaignLogs should delegate to campaigns service', async () => {
    await service.getCampaignLogs('c1');
    expect(campaignsService.getCampaignLogs).toHaveBeenCalledWith('c1');
  });

  it('getOrCreateStream should delegate to campaigns service', () => {
    service.getOrCreateStream('c1');
    expect(campaignsService.getOrCreateStream).toHaveBeenCalledWith('c1');
  });

  it('launchCampaign should delegate to campaigns service', async () => {
    const dto = { name: 'Campaign', subject: 'Subject', htmlContent: 'Html' };
    await service.launchCampaign(dto);
    expect(campaignsService.launchCampaign).toHaveBeenCalledWith(dto);
  });
});
