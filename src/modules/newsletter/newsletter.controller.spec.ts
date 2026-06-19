import { Test, TestingModule } from '@nestjs/testing';
import { NewsletterController } from './newsletter.controller';
import { NewsletterService } from './newsletter.service';
import { SubscribeDto, UnsubscribeDto } from './dto/subscribe.dto';
import { CreateCampaignDto, UpdateCampaignDto } from './dto/campaign.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { Response } from 'express';

describe('NewsletterController', () => {
  let controller: NewsletterController;
  let service: NewsletterService;

  const mockNewsletterService = {
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
    updatePreferences: jest.fn(),
    getSubscribers: jest.fn(),
    getCampaigns: jest.fn(),
    createCampaign: jest.fn(),
    updateCampaign: jest.fn(),
    sendCampaign: jest.fn(),
    getCampaignStats: jest.fn(),
    previewCampaignHtml: jest.fn(),
  };

  const mockGuard = {
    canActivate: jest.fn().mockReturnValue(true),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [NewsletterController],
      providers: [
        {
          provide: NewsletterService,
          useValue: mockNewsletterService,
        },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideGuard(AdminGuard)
      .useValue(mockGuard)
      .compile();

    controller = module.get<NewsletterController>(NewsletterController);
    service = module.get<NewsletterService>(NewsletterService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('subscribe', () => {
    it('should call service.subscribe', async () => {
      const dto: SubscribeDto = { email: 'test@test.com', fullName: 'Test User' };
      mockNewsletterService.subscribe.mockResolvedValue({ message: 'Success' });
      const result = await controller.subscribe(dto);
      expect(service.subscribe).toHaveBeenCalledWith(dto.email, dto.fullName);
      expect(result).toEqual({ message: 'Success' });
    });
  });

  describe('unsubscribe', () => {
    it('should call service.unsubscribe', async () => {
      const dto: UnsubscribeDto = { email: 'test@test.com' };
      mockNewsletterService.unsubscribe.mockResolvedValue({ message: 'Success' });
      const result = await controller.unsubscribe(dto);
      expect(service.unsubscribe).toHaveBeenCalledWith(dto.email);
      expect(result).toEqual({ message: 'Success' });
    });
  });

  describe('updatePreferences', () => {
    it('should call service.updatePreferences', async () => {
      const dto = { email: 'test@test.com', preferences: { weekly: true } };
      mockNewsletterService.updatePreferences.mockResolvedValue({ message: 'Success' });
      await controller.updatePreferences(dto);
      expect(service.updatePreferences).toHaveBeenCalledWith(dto.email, dto.preferences);
    });
  });

  describe('getSubscribers', () => {
    it('should call service.getSubscribers', async () => {
      const pagination = { page: 1, limit: 20 };
      const search = 'test';
      mockNewsletterService.getSubscribers.mockResolvedValue({ data: [], meta: {} });
      await controller.getSubscribers(pagination, search);
      expect(service.getSubscribers).toHaveBeenCalledWith(pagination, search);
    });
  });

  describe('getCampaigns', () => {
    it('should call service.getCampaigns', async () => {
      const pagination = { page: 1, limit: 20 };
      mockNewsletterService.getCampaigns.mockResolvedValue({ data: [], meta: {} });
      await controller.getCampaigns(pagination);
      expect(service.getCampaigns).toHaveBeenCalledWith(pagination);
    });
  });

  describe('createCampaign', () => {
    it('should call service.createCampaign', async () => {
      const dto: CreateCampaignDto = { subject: 'Sub', htmlContent: 'Html' };
      mockNewsletterService.createCampaign.mockResolvedValue({ id: '1' });
      await controller.createCampaign(dto);
      expect(service.createCampaign).toHaveBeenCalledWith(
        dto.subject,
        dto.htmlContent,
        dto.signature,
        dto.plainText,
      );
    });
  });

  describe('updateCampaign', () => {
    it('should call service.updateCampaign', async () => {
      const id = '1';
      const dto: UpdateCampaignDto = { subject: 'New Sub' };
      mockNewsletterService.updateCampaign.mockResolvedValue({ id: '1' });
      await controller.updateCampaign(id, dto);
      expect(service.updateCampaign).toHaveBeenCalledWith(id, dto);
    });
  });

  describe('sendCampaign', () => {
    it('should call service.sendCampaign', async () => {
      const id = '1';
      mockNewsletterService.sendCampaign.mockResolvedValue({ message: 'Sent' });
      await controller.sendCampaign(id);
      expect(service.sendCampaign).toHaveBeenCalledWith(id);
    });
  });

  describe('previewCampaign', () => {
    it('should call service.previewCampaignHtml and return as HTML', async () => {
      const body = { htmlContent: 'Html', signature: 'Sig' };
      const res = { setHeader: jest.fn(), send: jest.fn() };
      mockNewsletterService.previewCampaignHtml.mockReturnValue('<html></html>');

      controller.previewCampaign(body, res as any);

      expect(service.previewCampaignHtml).toHaveBeenCalledWith(body.htmlContent, body.signature);
      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/html; charset=utf-8');
      expect(res.send).toHaveBeenCalledWith('<html></html>');
    });
  });

  describe('getCampaignStats', () => {
    it('should call service.getCampaignStats', async () => {
      const id = '1';
      mockNewsletterService.getCampaignStats.mockResolvedValue({ totalSent: 10 });
      await controller.getCampaignStats(id);
      expect(service.getCampaignStats).toHaveBeenCalledWith(id);
    });
  });
});
