import { Test, TestingModule } from '@nestjs/testing';
import { OutreachController } from './outreach.controller';
import { OutreachService } from './outreach.service';
import { ImportCompaniesDto, LaunchCampaignDto } from './dto/outreach.dto';
import { OutreachFilterDto } from './dto/outreach-filter.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { Subject } from 'rxjs';

describe('OutreachController', () => {
  let controller: OutreachController;
  let service: OutreachService;

  const mockOutreachService = {
    getCompanies: jest.fn(),
    importCompanies: jest.fn(),
    deleteCompany: jest.fn(),
    getCampaigns: jest.fn(),
    launchCampaign: jest.fn(),
    getCampaignLogs: jest.fn(),
    getOrCreateStream: jest.fn(),
  };

  const mockGuard = {
    canActivate: jest.fn().mockReturnValue(true),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [OutreachController],
      providers: [
        {
          provide: OutreachService,
          useValue: mockOutreachService,
        },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideGuard(AdminGuard)
      .useValue(mockGuard)
      .compile();

    controller = module.get<OutreachController>(OutreachController);
    service = module.get<OutreachService>(OutreachService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getCompanies', () => {
    it('should call service.getCompanies', async () => {
      const filter: OutreachFilterDto = { page: 1, limit: 20 };
      mockOutreachService.getCompanies.mockResolvedValue({ data: [], meta: {} });
      await controller.getCompanies(filter);
      expect(service.getCompanies).toHaveBeenCalledWith(filter);
    });
  });

  describe('importCompanies', () => {
    it('should call service.importCompanies', async () => {
      const dto: ImportCompaniesDto = { companies: [{ name: 'Test' }] };
      mockOutreachService.importCompanies.mockResolvedValue({ imported: 1 });
      await controller.importCompanies(dto);
      expect(service.importCompanies).toHaveBeenCalledWith(dto);
    });
  });

  describe('deleteCompany', () => {
    it('should call service.deleteCompany', async () => {
      const id = '1';
      mockOutreachService.deleteCompany.mockResolvedValue(undefined);
      await controller.deleteCompany(id);
      expect(service.deleteCompany).toHaveBeenCalledWith(id);
    });
  });

  describe('getCampaigns', () => {
    it('should call service.getCampaigns', async () => {
      const filter: OutreachFilterDto = { page: 1, limit: 20 };
      mockOutreachService.getCampaigns.mockResolvedValue({ data: [], meta: {} });
      await controller.getCampaigns(filter);
      expect(service.getCampaigns).toHaveBeenCalledWith(filter);
    });
  });

  describe('launchCampaign', () => {
    it('should call service.launchCampaign', async () => {
      const dto: LaunchCampaignDto = { name: 'Camp', subject: 'Sub' };
      mockOutreachService.launchCampaign.mockResolvedValue({ id: '1' });
      await controller.launchCampaign(dto);
      expect(service.launchCampaign).toHaveBeenCalledWith(dto);
    });
  });

  describe('getCampaignLogs', () => {
    it('should call service.getCampaignLogs', async () => {
      const id = '1';
      mockOutreachService.getCampaignLogs.mockResolvedValue([]);
      await controller.getCampaignLogs(id);
      expect(service.getCampaignLogs).toHaveBeenCalledWith(id);
    });
  });

  describe('streamCampaignLogs', () => {
    it('should call service.getOrCreateStream', () => {
      const id = '1';
      const subject = new Subject();
      mockOutreachService.getOrCreateStream.mockReturnValue(subject);
      const req = { headers: {} };
      const res = {
        setHeader: jest.fn(),
        flushHeaders: jest.fn(),
        write: jest.fn(),
        end: jest.fn(),
        on: jest.fn(),
      };

      controller.streamCampaignLogs(id, req as any, res as any);

      expect(service.getOrCreateStream).toHaveBeenCalledWith(id);
      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/event-stream');
    });
  });
});
