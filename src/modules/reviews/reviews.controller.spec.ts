import { Test, TestingModule } from '@nestjs/testing';
import { ReviewsController, AdminReviewsController } from './reviews.controller';
import { ReviewsService } from './reviews.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { NoCacheCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { ExecutionContext } from '@nestjs/common';

describe('Reviews Modules Controllers', () => {
  let reviewsController: ReviewsController;
  let adminReviewsController: AdminReviewsController;
  let service: ReviewsService;

  const mockReview = {
    id: 'rev-1',
    product_id: 'prod-1',
    user_id: 'user-1',
    rating: 5,
    comment: 'Great!',
    is_approved: false,
    created_at: new Date().toISOString(),
  };

  const mockReviewsService = {
    getReviewsByProduct: jest.fn(),
    getMyReviews: jest.fn(),
    createReview: jest.fn(),
    deleteMyReview: jest.fn(),
    getAllReviews: jest.fn(),
    approveReview: jest.fn(),
    replyToReview: jest.fn(),
    adminDeleteReview: jest.fn(),
  };

  const mockGuard = {
    canActivate: (context: ExecutionContext) => true,
  };

  const mockInterceptor = {
    intercept: (context: ExecutionContext, next: any) => next.handle(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ReviewsController, AdminReviewsController],
      providers: [
        {
          provide: ReviewsService,
          useValue: mockReviewsService,
        },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideGuard(AdminGuard)
      .useValue(mockGuard)
      .overrideInterceptor(NoCacheCacheControlInterceptor)
      .useValue(mockInterceptor)
      .compile();

    reviewsController = module.get<ReviewsController>(ReviewsController);
    adminReviewsController = module.get<AdminReviewsController>(AdminReviewsController);
    service = module.get<ReviewsService>(ReviewsService);
  });

  describe('ReviewsController', () => {
    it('should be defined', () => {
      expect(reviewsController).toBeDefined();
    });

    it('getProductReviews should return reviews for a product', async () => {
      mockReviewsService.getReviewsByProduct.mockResolvedValue([mockReview]);
      const result = await reviewsController.getProductReviews('prod-1');
      expect(service.getReviewsByProduct).toHaveBeenCalledWith('prod-1');
      expect(result).toEqual([mockReview]);
    });

    it('getMyReviews should return reviews for the authenticated user', async () => {
      mockReviewsService.getMyReviews.mockResolvedValue([mockReview]);
      const result = await reviewsController.getMyReviews({ user: { id: 'user-1' } } as any);
      expect(service.getMyReviews).toHaveBeenCalledWith('user-1');
      expect(result).toEqual([mockReview]);
    });

    it('createReview should create a review', async () => {
      const dto = { product_id: 'prod-1', rating: 5 };
      mockReviewsService.createReview.mockResolvedValue(mockReview);
      const result = await reviewsController.createReview(
        dto as any,
        { user: { id: 'user-1' } } as any,
      );
      expect(service.createReview).toHaveBeenCalledWith('user-1', dto);
      expect(result.message).toContain('Reseña enviada');
    });

    it('deleteMyReview should delete own review', async () => {
      mockReviewsService.deleteMyReview.mockResolvedValue(undefined);
      const result = await reviewsController.deleteMyReview('rev-1', {
        user: { id: 'user-1' },
      } as any);
      expect(service.deleteMyReview).toHaveBeenCalledWith('rev-1', 'user-1');
      expect(result.message).toBe('Reseña eliminada correctamente');
    });
  });

  describe('AdminReviewsController', () => {
    it('should be defined', () => {
      expect(adminReviewsController).toBeDefined();
    });

    it('getAllReviews should return all reviews', async () => {
      mockReviewsService.getAllReviews.mockResolvedValue([mockReview]);
      const result = await adminReviewsController.getAllReviews();
      expect(service.getAllReviews).toHaveBeenCalled();
      expect(result).toEqual([mockReview]);
    });

    it('approveReview should approve a review', async () => {
      mockReviewsService.approveReview.mockResolvedValue({ ...mockReview, is_approved: true });
      const result = await adminReviewsController.approveReview('rev-1');
      expect(service.approveReview).toHaveBeenCalledWith('rev-1');
      expect(result.message).toBe('Reseña aprobada y publicada');
    });

    it('replyToReview should save admin reply', async () => {
      const dto = { reply: 'Thanks!' };
      mockReviewsService.replyToReview.mockResolvedValue({ ...mockReview, admin_reply: 'Thanks!' });
      const result = await adminReviewsController.replyToReview('rev-1', dto);
      expect(service.replyToReview).toHaveBeenCalledWith('rev-1', dto);
      expect(result.message).toBe('Respuesta enviada correctamente');
    });

    it('deleteReview should delete review as admin', async () => {
      mockReviewsService.adminDeleteReview.mockResolvedValue(undefined);
      const result = await adminReviewsController.deleteReview('rev-1');
      expect(service.adminDeleteReview).toHaveBeenCalledWith('rev-1');
      expect(result.message).toBe('Reseña eliminada');
    });
  });
});
