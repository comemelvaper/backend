import { Test, TestingModule } from '@nestjs/testing';
import { ReviewsService } from './reviews.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import {
  InternalServerErrorException,
  ConflictException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';

describe('ReviewsService', () => {
  let service: ReviewsService;
  let mockClient: any;

  const mockReview = {
    id: 'r1',
    product_id: 'p1',
    user_id: 'u1',
    rating: 5,
    comment: 'Good',
    photos: [],
    is_approved: true,
    admin_reply: null,
    created_at: '2024-01-01T10:00:00Z',
  };

  const mockUser = { id: 'u1', full_name: 'John Doe' };

  beforeEach(async () => {
    mockClient = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockReturnThis(),
      single: jest.fn().mockReturnThis(),
      then: jest.fn((resolve) => resolve({ data: [], error: null })),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReviewsService,
        {
          provide: SupabaseService,
          useValue: { getAdminClient: () => mockClient },
        },
      ],
    }).compile();

    service = module.get<ReviewsService>(ReviewsService);
  });

  describe('getReviewsByProduct', () => {
    it('should return mapped reviews with user names', async () => {
      mockClient.then
        .mockImplementationOnce((resolve) => resolve({ data: [mockReview], error: null })) // reviews
        .mockImplementationOnce((resolve) => resolve({ data: [mockUser], error: null })); // users

      const res = await service.getReviewsByProduct('p1');
      expect(res[0].user_name).toBe('John Doe');
      expect(mockClient.from).toHaveBeenCalledWith('product_reviews');
    });

    it('should return empty array on error', async () => {
      mockClient.then.mockImplementationOnce((resolve) =>
        resolve({ data: null, error: { message: 'Fail' } }),
      );
      const res = await service.getReviewsByProduct('p1');
      expect(res).toEqual([]);
    });
  });

  describe('createReview', () => {
    it('should create a review if none exists', async () => {
      mockClient.then
        .mockImplementationOnce((resolve) => resolve({ data: null, error: null })) // existence check
        .mockImplementationOnce((resolve) => resolve({ data: mockReview, error: null })) // insert
        .mockImplementationOnce((resolve) => resolve({ data: [mockUser], error: null })); // user name

      const res = await service.createReview('u1', { productId: 'p1', rating: 5 });
      expect(res.id).toBe('r1');
    });

    it('should throw ConflictException if review already exists', async () => {
      mockClient.then.mockImplementationOnce((resolve) =>
        resolve({ data: { id: 'existing' }, error: null }),
      );
      await expect(service.createReview('u1', { productId: 'p1', rating: 5 })).rejects.toThrow(
        ConflictException,
      );
    });

    it('should throw InternalServerErrorException on insert error', async () => {
      mockClient.then
        .mockImplementationOnce((resolve) => resolve({ data: null, error: null }))
        .mockImplementationOnce((resolve) =>
          resolve({ data: null, error: { message: 'Insert Fail' } }),
        );
      await expect(service.createReview('u1', { productId: 'p1', rating: 5 })).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('deleteMyReview', () => {
    it('should delete if owner', async () => {
      mockClient.then
        .mockImplementationOnce((resolve) =>
          resolve({ data: { id: 'r1', user_id: 'u1' }, error: null }),
        ) // existence
        .mockImplementationOnce((resolve) => resolve({ error: null })); // delete

      await service.deleteMyReview('r1', 'u1');
      expect(mockClient.delete).toHaveBeenCalled();
    });

    it('should throw ForbiddenException if not owner', async () => {
      mockClient.then.mockImplementationOnce((resolve) =>
        resolve({ data: { id: 'r1', user_id: 'other' }, error: null }),
      );
      await expect(service.deleteMyReview('r1', 'u1')).rejects.toThrow(ForbiddenException);
    });

    it('should throw NotFoundException if missing', async () => {
      mockClient.then.mockImplementationOnce((resolve) => resolve({ data: null, error: null }));
      await expect(service.deleteMyReview('r1', 'u1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('getAllReviews (Admin)', () => {
    it('should return reviews with product and user names', async () => {
      mockClient.then
        .mockImplementationOnce((resolve) => resolve({ data: [mockReview], error: null })) // reviews
        .mockImplementationOnce((resolve) => resolve({ data: [mockUser], error: null })) // users
        .mockImplementationOnce((resolve) =>
          resolve({ data: [{ id: 'p1', name: 'Product Name' }], error: null }),
        ); // products

      const res = await service.getAllReviews();
      expect(res[0].product_name).toBe('Product Name');
      expect(res[0].user_name).toBe('John Doe');
    });
  });

  describe('approveReview', () => {
    it('should update and return review', async () => {
      mockClient.then
        .mockImplementationOnce((resolve) => resolve({ data: mockReview, error: null })) // update
        .mockImplementationOnce((resolve) => resolve({ data: [mockUser], error: null })); // users

      const res = await service.approveReview('r1');
      expect(res.is_approved).toBe(true);
    });
  });

  describe('adminDeleteReview', () => {
    it('should delete by admin', async () => {
      mockClient.then
        .mockImplementationOnce((resolve) => resolve({ data: { id: 'r1' }, error: null }))
        .mockImplementationOnce((resolve) => resolve({ error: null }));
      await service.adminDeleteReview('r1');
      expect(mockClient.delete).toHaveBeenCalled();
    });
  });
});
