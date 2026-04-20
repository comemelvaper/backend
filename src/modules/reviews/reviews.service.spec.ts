import { Test, TestingModule } from '@nestjs/testing';
import {
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { ReviewsService } from './reviews.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('ReviewsService', () => {
  let service: ReviewsService;
  let module: TestingModule;

  const makeChain = () => ({
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    order: jest.fn().mockResolvedValue({ data: [], error: null }),
    single: jest.fn().mockResolvedValue({ data: null, error: null }),
    maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
  });

  let mockChain: ReturnType<typeof makeChain>;
  const mockSupabaseService = { getAdminClient: jest.fn() };

  const mockReviewRow = {
    id: 'r1',
    product_id: 'p1',
    user_id: 'u1',
    rating: 5,
    comment: 'Excelente producto',
    photos: null,
    is_approved: true,
    admin_reply: null,
    created_at: '2024-01-01',
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    mockChain = makeChain();
    mockSupabaseService.getAdminClient.mockReturnValue(mockChain);

    module = await Test.createTestingModule({
      providers: [ReviewsService, { provide: SupabaseService, useValue: mockSupabaseService }],
    }).compile();

    service = module.get<ReviewsService>(ReviewsService);
  });

  afterEach(async () => {
    await module.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // ─── getReviewsByProduct ──────────────────────────────────────────────────

  describe('getReviewsByProduct()', () => {
    it('should return approved reviews for a product', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                order: jest.fn().mockResolvedValue({ data: [mockReviewRow], error: null }),
              }),
            }),
            // profiles lookup: select('id, full_name').in('id', userIds)
            in: jest
              .fn()
              .mockResolvedValue({ data: [{ id: 'u1', full_name: 'Juan Pérez' }], error: null }),
          }),
        }),
      });

      // Re-setup service with new mock
      await module.close();
      module = await Test.createTestingModule({
        providers: [ReviewsService, { provide: SupabaseService, useValue: mockSupabaseService }],
      }).compile();
      service = module.get<ReviewsService>(ReviewsService);

      const result = await service.getReviewsByProduct('p1');

      expect(Array.isArray(result)).toBe(true);
    });

    it('should return empty array on DB error', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                order: jest.fn().mockResolvedValue({ data: null, error: { message: 'DB error' } }),
              }),
            }),
          }),
        }),
      });

      await module.close();
      module = await Test.createTestingModule({
        providers: [ReviewsService, { provide: SupabaseService, useValue: mockSupabaseService }],
      }).compile();
      service = module.get<ReviewsService>(ReviewsService);

      const result = await service.getReviewsByProduct('p1');

      expect(result).toEqual([]);
    });
  });

  // ─── createReview ─────────────────────────────────────────────────────────

  describe('createReview()', () => {
    it('should throw ConflictException when user already reviewed the product', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { id: 'r1' },
                  error: null,
                }),
              }),
            }),
          }),
        }),
      });

      await module.close();
      module = await Test.createTestingModule({
        providers: [ReviewsService, { provide: SupabaseService, useValue: mockSupabaseService }],
      }).compile();
      service = module.get<ReviewsService>(ReviewsService);

      await expect(
        service.createReview('u1', { productId: 'p1', rating: 5, comment: 'Great' }),
      ).rejects.toThrow(ConflictException);
    });

    it('should create a review successfully', async () => {
      let callCount = 0;
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
                order: jest.fn().mockResolvedValue({ data: [], error: null }),
              }),
            }),
            in: jest.fn().mockResolvedValue({ data: [], error: null }),
          }),
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              single: jest.fn().mockImplementation(() => {
                callCount++;
                return Promise.resolve({ data: mockReviewRow, error: null });
              }),
            }),
          }),
          in: jest.fn().mockResolvedValue({ data: [], error: null }),
        }),
      });

      await module.close();
      module = await Test.createTestingModule({
        providers: [ReviewsService, { provide: SupabaseService, useValue: mockSupabaseService }],
      }).compile();
      service = module.get<ReviewsService>(ReviewsService);

      const result = await service.createReview('u1', {
        productId: 'p1',
        rating: 5,
        comment: 'Excelente',
      });

      expect(result.id).toBe('r1');
      expect(result.rating).toBe(5);
    });
  });

  // ─── deleteMyReview ───────────────────────────────────────────────────────

  describe('deleteMyReview()', () => {
    it('should throw NotFoundException when review does not exist', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        }),
      });

      await module.close();
      module = await Test.createTestingModule({
        providers: [ReviewsService, { provide: SupabaseService, useValue: mockSupabaseService }],
      }).compile();
      service = module.get<ReviewsService>(ReviewsService);

      await expect(service.deleteMyReview('nonexistent', 'u1')).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user does not own the review', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: 'r1', user_id: 'other-user' },
                error: null,
              }),
            }),
          }),
        }),
      });

      await module.close();
      module = await Test.createTestingModule({
        providers: [ReviewsService, { provide: SupabaseService, useValue: mockSupabaseService }],
      }).compile();
      service = module.get<ReviewsService>(ReviewsService);

      await expect(service.deleteMyReview('r1', 'u1')).rejects.toThrow(ForbiddenException);
    });

    it('should delete a review successfully', async () => {
      let deleteEqCalled = false;
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: 'r1', user_id: 'u1' },
                error: null,
              }),
            }),
          }),
          delete: jest.fn().mockReturnValue({
            eq: jest.fn().mockImplementation(() => {
              deleteEqCalled = true;
              return Promise.resolve({ error: null });
            }),
          }),
        }),
      });

      await module.close();
      module = await Test.createTestingModule({
        providers: [ReviewsService, { provide: SupabaseService, useValue: mockSupabaseService }],
      }).compile();
      service = module.get<ReviewsService>(ReviewsService);

      await expect(service.deleteMyReview('r1', 'u1')).resolves.toBeUndefined();
      expect(deleteEqCalled).toBe(true);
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

      await module.close();
      module = await Test.createTestingModule({
        providers: [ReviewsService, { provide: SupabaseService, useValue: mockSupabaseService }],
      }).compile();
      service = module.get<ReviewsService>(ReviewsService);

      await expect(service.deleteMyReview('r1', 'u1')).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  // ─── getMyReviews ─────────────────────────────────────────────────────────

  describe('getMyReviews()', () => {
    it('should return reviews for a user', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              order: jest.fn().mockResolvedValue({ data: [mockReviewRow], error: null }),
            }),
            // profiles lookup: select('id, full_name').in('id', userIds)
            in: jest.fn().mockResolvedValue({ data: [], error: null }),
          }),
        }),
      });

      await module.close();
      module = await Test.createTestingModule({
        providers: [ReviewsService, { provide: SupabaseService, useValue: mockSupabaseService }],
      }).compile();
      service = module.get<ReviewsService>(ReviewsService);

      const result = await service.getMyReviews('u1');

      expect(Array.isArray(result)).toBe(true);
    });

    it('should return empty array on DB error', async () => {
      mockSupabaseService.getAdminClient.mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              order: jest.fn().mockResolvedValue({ data: null, error: { message: 'DB error' } }),
            }),
          }),
        }),
      });

      await module.close();
      module = await Test.createTestingModule({
        providers: [ReviewsService, { provide: SupabaseService, useValue: mockSupabaseService }],
      }).compile();
      service = module.get<ReviewsService>(ReviewsService);

      const result = await service.getMyReviews('u1');

      expect(result).toEqual([]);
    });
  });
});
