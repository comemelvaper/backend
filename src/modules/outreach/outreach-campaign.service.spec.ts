import { Test, TestingModule } from '@nestjs/testing';
import { OutreachCampaignService } from './outreach-campaign.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { ConfigService } from '@nestjs/config';
import { OutreachCompaniesService } from './outreach-companies.service';
import { InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { Subject } from 'rxjs';

// Mock Anthropic and Resend
jest.mock('@anthropic-ai/sdk', () => {
  return jest.fn().mockImplementation(() => ({
    messages: {
      create: jest.fn().mockResolvedValue({
        content: [{ type: 'text', text: '<html><body>Email</body></html>' }],
      }),
    },
  }));
});

jest.mock('resend', () => {
  return {
    Resend: jest.fn().mockImplementation(() => ({
      emails: {
        send: jest.fn().mockResolvedValue({ data: { id: '1' }, error: null }),
      },
    })),
  };
});

describe('OutreachCampaignService', () => {
  let service: OutreachCampaignService;
  let supabase: SupabaseService;
  let companiesService: OutreachCompaniesService;

  const mockQueryBuilder = {
    select: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    range: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    not: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    single: jest.fn().mockReturnThis(),
    then: jest.fn().mockImplementation((onFulfilled) => {
      return Promise.resolve(onFulfilled({ data: [], error: null, count: 0 }));
    }),
  };

  const mockSupabaseService = {
    getAdminClient: jest.fn().mockReturnValue({
      from: jest.fn().mockReturnValue(mockQueryBuilder),
    }),
  };

  const mockConfigService = {
    get: jest.fn((key, defaultValue) => {
      if (key === 'ANTHROPIC_API_KEY') return 'test-key';
      if (key === 'RESEND_API_KEY') return 'test-key';
      if (key === 'BRAVE_SEARCH_API_KEY') return 'test-key';
      return defaultValue;
    }),
  };

  const mockCompaniesService = {
    isDuplicateCompany: jest.fn(),
    insertScrapedCompany: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OutreachCampaignService,
        { provide: SupabaseService, useValue: mockSupabaseService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: OutreachCompaniesService, useValue: mockCompaniesService },
      ],
    }).compile();

    service = module.get<OutreachCampaignService>(OutreachCampaignService);
    supabase = module.get<SupabaseService>(SupabaseService);
    companiesService = module.get<OutreachCompaniesService>(OutreachCompaniesService);
  });

  const setMockResponse = (data: any, error: any = null, count: number | null = null) => {
    mockQueryBuilder.then.mockImplementationOnce((resolve) => resolve({ data, error, count }));
  };

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getCampaigns', () => {
    it('should return paginated campaigns', async () => {
      setMockResponse([], null, 0);
      const result = await service.getCampaigns();
      expect(result.data).toEqual([]);
      expect(mockQueryBuilder.select).toHaveBeenCalled();
    });

    it('should throw on error', async () => {
      setMockResponse(null, { message: 'Fail' });
      await expect(service.getCampaigns()).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('getCampaignLogs', () => {
    it('should return mapped logs', async () => {
      const mockLogs = [
        {
          level: 'info',
          message: 'test',
          created_at: 'now',
          outreach_companies: { name: 'Comp1' },
        },
      ];
      setMockResponse(mockLogs, null);
      const result = await service.getCampaignLogs('1');
      expect(result[0].companyName).toBe('Comp1');
    });
  });

  describe('getOrCreateStream', () => {
    it('should return a subject', () => {
      const stream = service.getOrCreateStream('1');
      expect(stream).toBeInstanceOf(Subject);
      expect(service.getOrCreateStream('1')).toBe(stream);
    });
  });

  describe('launchCampaign', () => {
    it('should throw NotFoundException if no targets found', async () => {
      setMockResponse([], null); // targets query
      await expect(service.launchCampaign({ name: 'N', subject: 'S' })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should create campaign record and start background process', async () => {
      const mockTargets = [{ id: 'c1', name: 'Comp1', email: 'test@test.com' }];
      const mockCampaign = { id: 'camp1', name: 'N', subject: 'S', status: 'running' };

      setMockResponse(mockTargets, null); // targets
      setMockResponse(mockCampaign, null); // insert campaign

      const result = await service.launchCampaign({ name: 'N', subject: 'S' });

      expect(result.id).toBe('camp1');
      expect(mockQueryBuilder.insert).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'running' }),
      );
    });
  });

  describe('dailyScrape', () => {
    it('should skip if BRAVE_SEARCH_API_KEY is missing', async () => {
      mockConfigService.get.mockReturnValueOnce(''); // brave key
      const loggerSpy = jest.spyOn((service as any).logger, 'debug');
      await service.dailyScrape();
      expect(loggerSpy).toHaveBeenCalledWith(expect.stringContaining('not configured'));
    });
  });
});
