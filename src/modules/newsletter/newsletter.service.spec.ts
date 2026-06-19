import { Test, TestingModule } from '@nestjs/testing';
import {
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { NewsletterService } from './newsletter.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { EmailQueueService } from '../notifications/email-queue.service';
import { createSupabaseMock } from '../../../test/utils/supabase-mock.builder';

describe('NewsletterService', () => {
  let service: NewsletterService;
  let mockSupabaseClient: any;
  let emailQueue: EmailQueueService;

  beforeEach(async () => {
    mockSupabaseClient = createSupabaseMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NewsletterService,
        {
          provide: SupabaseService,
          useValue: { getAdminClient: jest.fn().mockReturnValue(mockSupabaseClient) },
        },
        {
          provide: EmailQueueService,
          useValue: { enqueue: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get<NewsletterService>(NewsletterService);
    emailQueue = module.get<EmailQueueService>(EmailQueueService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('subscribe', () => {
    it('should create new subscriber', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) => resolve({ data: null, error: null })) // maybeSingle
        .mockImplementationOnce((resolve: any) => resolve({ error: null })); // insert
      const result = await service.subscribe('test@test.com');
      expect(result.message).toContain('Te suscribiste');
      expect(emailQueue.enqueue).toHaveBeenCalled();
    });

    it('should reactivate inactive subscriber', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: { id: '1', active: false },
            error: null,
          }),
        ) // maybeSingle
        .mockImplementationOnce((resolve: any) => resolve({ error: null })); // update
      const result = await service.subscribe('test@test.com');
      expect(result.message).toContain('Te suscribiste');
      expect(mockSupabaseClient.update).toHaveBeenCalled();
    });

    it('should return message if already active', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({
          data: { id: '1', active: true },
          error: null,
        }),
      );
      const result = await service.subscribe('test@test.com');
      expect(result.message).toContain('Ya estás suscrito');
    });
  });

  describe('unsubscribe', () => {
    it('should unsubscribe successfully', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: { id: '1', active: true },
            error: null,
          }),
        ) // maybeSingle
        .mockImplementationOnce((resolve: any) => resolve({ error: null })); // update
      const result = await service.unsubscribe('test@test.com');
      expect(result.message).toContain('Te desuscribiste correctamente');
    });

    it('should return message if already inactive', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({
          data: { id: '1', active: false },
          error: null,
        }),
      );
      const result = await service.unsubscribe('test@test.com');
      expect(result.message).toContain('Ya estás desuscrito');
    });
  });

  describe('updatePreferences', () => {
    it('should update preferences successfully', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) => resolve({ error: null }));
      const result = await service.updatePreferences('test@test.com', { pref: true });
      expect(result.message).toBe('Preferencias actualizadas correctamente.');
    });

    it('should throw InternalServerErrorException if update fails', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ error: { message: 'Fail' } }),
      );
      await expect(service.updatePreferences('t@t.com', {})).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('getSubscribers', () => {
    it('should return paginated subscribers', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) => resolve({ count: 100, error: null })) // select count
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: [{ email: 't@t.com' }],
            error: null,
          }),
        ); // range select

      const result = await service.getSubscribers({ page: 1, limit: 10 });
      expect(result.data).toHaveLength(1);
      expect(result.meta.total).toBe(100);
    });

    it('should handle search pattern', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) => resolve({ count: 1, error: null }))
        .mockImplementationOnce((resolve: any) => resolve({ data: [], error: null }));
      await service.getSubscribers({ page: 1, limit: 10 }, 'search');
      expect(mockSupabaseClient.or).toHaveBeenCalled();
    });
  });

  describe('getCampaigns', () => {
    it('should return paginated campaigns', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) => resolve({ count: 50, error: null }))
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: [{ subject: 'C1' }],
            error: null,
          }),
        );

      const result = await service.getCampaigns({ page: 1, limit: 10 });
      expect(result.data).toHaveLength(1);
    });
  });

  describe('createCampaign', () => {
    it('should create campaign successfully', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ data: { id: 'c1' }, error: null }),
      );
      const result = await service.createCampaign('Subj', 'Html');
      expect(result.id).toBe('c1');
    });
  });

  describe('updateCampaign', () => {
    it('should update draft campaign successfully', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: { id: 'c1', status: 'draft' },
            error: null,
          }),
        )
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: { id: 'c1', subject: 'New' },
            error: null,
          }),
        );
      const result = await service.updateCampaign('c1', { subject: 'New' });
      expect(result.subject).toBe('New');
    });

    it('should throw BadRequestException if not draft', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({
          data: { id: 'c1', status: 'sent' },
          error: null,
        }),
      );
      await expect(service.updateCampaign('c1', { subject: 'New' })).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('sendCampaign', () => {
    it('should send campaign successfully', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: { id: 'c1', status: 'draft', subject: 'S', html_content: 'H' },
            error: null,
          }),
        ) // 1. single fetch campaign
        .mockImplementationOnce((resolve: any) => resolve({ error: null })) // 2. update status sending
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: [{ id: 's1', email: 's1@t.com' }],
            error: null,
          }),
        ) // 3. select subscribers
        .mockImplementation((resolve: any) => resolve({ error: null })); // 4+. rest of updates/inserts

      const result = await service.sendCampaign('c1');
      expect(result.message).toContain('Campana enviada');
      expect(emailQueue.enqueue).toHaveBeenCalled();
    });
  });

  describe('getCampaignStats', () => {
    it('should return stats successfully', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({
          data: { total_recipients: 10, total_sent: 8, total_failed: 2, status: 'sent' },
          error: null,
        }),
      );
      const result = await service.getCampaignStats('c1');
      expect(result.totalRecipients).toBe(10);
      expect(result.totalSent).toBe(8);
    });

    it('should throw NotFoundException if campaign not found', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({
          data: null,
          error: { message: 'Not found' },
        }),
      );
      await expect(service.getCampaignStats('c1')).rejects.toThrow(NotFoundException);
    });
  });
});
