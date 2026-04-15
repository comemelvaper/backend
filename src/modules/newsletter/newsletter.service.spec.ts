import { Test, TestingModule } from '@nestjs/testing';
import {
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { NewsletterService } from './newsletter.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { EmailQueueService } from '../notifications/email-queue.service';

describe('NewsletterService', () => {
  let service: NewsletterService;
  let module: TestingModule;

  const makeChain = () => ({
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    or: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    range: jest.fn().mockResolvedValue({ data: [], error: null }),
    single: jest.fn().mockResolvedValue({ data: null, error: null }),
    maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
  });

  let mockChain: ReturnType<typeof makeChain>;
  const mockSupabaseService = { getAdminClient: jest.fn() };
  const mockEmailQueue = { enqueue: jest.fn().mockResolvedValue(undefined) };

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    mockChain = makeChain();
    mockSupabaseService.getAdminClient.mockReturnValue(mockChain);

    module = await Test.createTestingModule({
      providers: [
        NewsletterService,
        { provide: SupabaseService, useValue: mockSupabaseService },
        { provide: EmailQueueService, useValue: mockEmailQueue },
      ],
    }).compile();

    service = module.get<NewsletterService>(NewsletterService);
  });

  afterEach(async () => {
    await module.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // ─── subscribe ────────────────────────────────────────────────────────────

  describe('subscribe()', () => {
    it('should subscribe a new email', async () => {
      // No existing subscriber
      mockChain.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
      // Insert succeeds
      mockChain.eq.mockResolvedValueOnce({ error: null });

      // Mock from() to return chain
      mockSupabaseService.getAdminClient.mockReturnValue({
        ...mockChain,
        from: jest.fn().mockReturnValue({
          ...mockChain,
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
          insert: jest.fn().mockResolvedValue({ error: null }),
        }),
      });

      const result = await service.subscribe('nuevo@test.com', 'Juan');

      expect(result.message).toContain('suscribiste');
    });

    it('should return already subscribed message for active subscriber', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: 'sub-1', active: true },
                error: null,
              }),
            }),
          }),
        }),
      });

      const result = await service.subscribe('existing@test.com');

      expect(result.message).toContain('Ya estás suscrito');
    });

    it('should reactivate an inactive subscriber', async () => {
      let updateCalled = false;
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: 'sub-1', active: false },
                error: null,
              }),
            }),
          }),
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockImplementation(() => {
              updateCalled = true;
              return Promise.resolve({ error: null });
            }),
          }),
        }),
      });

      const result = await service.subscribe('inactive@test.com', 'Juan');

      expect(result.message).toContain('suscribiste');
      expect(updateCalled).toBe(true);
    });
  });

  // ─── unsubscribe ──────────────────────────────────────────────────────────

  describe('unsubscribe()', () => {
    it('should unsubscribe an active subscriber', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: 'sub-1', active: true },
                error: null,
              }),
            }),
          }),
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: null }),
          }),
        }),
      });

      const result = await service.unsubscribe('active@test.com');

      expect(result.message).toContain('desuscribiste');
    });

    it('should return message when email not found', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        }),
      });

      const result = await service.unsubscribe('notfound@test.com');

      expect(result.message).toContain('no está en nuestra lista');
    });

    it('should return already unsubscribed message', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: 'sub-1', active: false },
                error: null,
              }),
            }),
          }),
        }),
      });

      const result = await service.unsubscribe('inactive@test.com');

      expect(result.message).toContain('Ya estás desuscrito');
    });

    it('should throw InternalServerErrorException on fetch error', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: null,
                error: { message: 'DB error' },
              }),
            }),
          }),
        }),
      });

      await expect(service.unsubscribe('error@test.com')).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  // ─── createCampaign ───────────────────────────────────────────────────────

  describe('createCampaign()', () => {
    it('should create a new campaign in draft status', async () => {
      const campaign = {
        id: 'c1',
        subject: 'Novedad de Marta',
        html_content: '<p>Hola!</p>',
        status: 'draft',
        total_recipients: 0,
        total_sent: 0,
        total_failed: 0,
        created_at: '2024-01-01',
        updated_at: '2024-01-01',
      };

      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: campaign, error: null }),
            }),
          }),
        }),
      });

      const result = await service.createCampaign('Novedad de Marta', '<p>Hola!</p>');

      expect(result).toEqual(campaign);
    });

    it('should throw InternalServerErrorException on insert error', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: null, error: { message: 'DB error' } }),
            }),
          }),
        }),
      });

      await expect(service.createCampaign('Subject', '<p>Content</p>')).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  // ─── updateCampaign ───────────────────────────────────────────────────────

  describe('updateCampaign()', () => {
    it('should throw NotFoundException when campaign does not exist', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: null,
                error: { message: 'Not found' },
              }),
            }),
          }),
        }),
      });

      await expect(
        service.updateCampaign('nonexistent', { subject: 'New subject' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when campaign is not in draft', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: { id: 'c1', status: 'sent' },
                error: null,
              }),
            }),
          }),
        }),
      });

      await expect(service.updateCampaign('c1', { subject: 'New subject' })).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ─── getCampaignStats ─────────────────────────────────────────────────────

  describe('getCampaignStats()', () => {
    it('should return campaign stats', async () => {
      const campaign = {
        total_recipients: 100,
        total_sent: 95,
        total_failed: 5,
        status: 'sent',
      };

      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: campaign, error: null }),
            }),
          }),
        }),
      });

      const result = await service.getCampaignStats('c1');

      expect(result.totalRecipients).toBe(100);
      expect(result.totalSent).toBe(95);
      expect(result.status).toBe('sent');
    });

    it('should throw NotFoundException when campaign not found', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: null, error: { message: 'Not found' } }),
            }),
          }),
        }),
      });

      await expect(service.getCampaignStats('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  // ─── previewCampaignHtml ──────────────────────────────────────────────────

  describe('previewCampaignHtml()', () => {
    it('should return HTML without script tags', () => {
      const htmlWithScript = '<p>Hello</p><script>alert("xss")</script>';
      const result = service.previewCampaignHtml(htmlWithScript);

      expect(result).not.toContain('<script>');
      expect(result).toContain('<p>Hello</p>');
    });

    it('should return HTML string', () => {
      const result = service.previewCampaignHtml('<p>Campaign content</p>');

      expect(typeof result).toBe('string');
      expect(result.length).toBeGreaterThan(0);
    });
  });
});
