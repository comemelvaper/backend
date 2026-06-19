import { Test, TestingModule } from '@nestjs/testing';
import { OutreachCompaniesService } from './outreach-companies.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { InternalServerErrorException } from '@nestjs/common';

describe('OutreachCompaniesService', () => {
  let service: OutreachCompaniesService;
  let supabase: SupabaseService;

  const mockQueryBuilder = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    or: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    range: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    ilike: jest.fn().mockReturnThis(),
    then: jest.fn().mockImplementation((onFulfilled) => {
      return Promise.resolve(onFulfilled({ data: [], error: null, count: 0 }));
    }),
  };

  const mockSupabaseService = {
    getAdminClient: jest.fn().mockReturnValue({
      from: jest.fn().mockReturnValue(mockQueryBuilder),
    }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OutreachCompaniesService,
        { provide: SupabaseService, useValue: mockSupabaseService },
      ],
    }).compile();

    service = module.get<OutreachCompaniesService>(OutreachCompaniesService);
    supabase = module.get<SupabaseService>(SupabaseService);
  });

  const setMockResponse = (data: any, error: any = null, count: number | null = null) => {
    mockQueryBuilder.then.mockImplementationOnce((resolve) => resolve({ data, error, count }));
  };

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getCompanies', () => {
    it('should fetch companies with filters', async () => {
      const filter = { page: 1, limit: 10, status: 'pending' as any, search: 'test' };
      setMockResponse([], null, 0);

      await service.getCompanies(filter);

      expect(mockQueryBuilder.select).toHaveBeenCalled();
      expect(mockQueryBuilder.eq).toHaveBeenCalledWith('status', 'pending');
      expect(mockQueryBuilder.range).toHaveBeenCalledWith(0, 9);
    });

    it('should throw InternalServerErrorException on error', async () => {
      setMockResponse(null, { message: 'DB Error' });
      await expect(service.getCompanies()).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('importCompanies', () => {
    it('should insert multiple companies', async () => {
      const dto = { companies: [{ name: 'C1' }, { name: 'C2' }] };
      setMockResponse([{ id: '1' }, { id: '2' }], null);

      const result = await service.importCompanies(dto);

      expect(mockQueryBuilder.insert).toHaveBeenCalledWith(dto.companies);
      expect(result.imported).toBe(2);
    });

    it('should return 0 if no companies provided', async () => {
      const result = await service.importCompanies({ companies: [] });
      expect(result.imported).toBe(0);
      expect(mockQueryBuilder.insert).not.toHaveBeenCalled();
    });
  });

  describe('deleteCompany', () => {
    it('should delete by id', async () => {
      setMockResponse({ error: null });
      await service.deleteCompany('1');
      expect(mockQueryBuilder.delete).toHaveBeenCalled();
      expect(mockQueryBuilder.eq).toHaveBeenCalledWith('id', '1');
    });
  });

  describe('isDuplicateCompany', () => {
    it('should check by email if provided', async () => {
      setMockResponse([{ id: '1' }]);
      const result = await service.isDuplicateCompany('Name', 'test@test.com');
      expect(mockQueryBuilder.eq).toHaveBeenCalledWith('email', 'test@test.com');
      expect(result).toBe(true);
    });

    it('should check by name if no email provided', async () => {
      setMockResponse([{ id: '1' }]); // Name match

      const result = await service.isDuplicateCompany('Name', null);
      expect(mockQueryBuilder.ilike).toHaveBeenCalledWith('name', 'Name');
      expect(result).toBe(true);
    });
  });

  describe('insertScrapedCompany', () => {
    it('should insert with pending status', async () => {
      const company = { name: 'Scraped', email: 's@s.com' } as any;
      setMockResponse({ error: null });

      await service.insertScrapedCompany(company);

      expect(mockQueryBuilder.insert).toHaveBeenCalledWith({ ...company, status: 'pending' });
    });
  });
});
