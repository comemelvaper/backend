import { Test, TestingModule } from '@nestjs/testing';
import { WishlistController } from './wishlist.controller';
import { WishlistService } from './wishlist.service';
import { SupabaseAuthGuard, SoftAuthGuard } from '../auth/guards/auth.guard';

describe('WishlistController', () => {
  let controller: WishlistController;
  let service: WishlistService;

  const mockWishlistService = {
    getWishlist: jest.fn(),
    addToWishlist: jest.fn(),
    removeFromWishlist: jest.fn(),
  };

  const mockGuard = {
    canActivate: jest.fn().mockReturnValue(true),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [WishlistController],
      providers: [
        {
          provide: WishlistService,
          useValue: mockWishlistService,
        },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideGuard(SoftAuthGuard)
      .useValue(mockGuard)
      .compile();

    controller = module.get<WishlistController>(WishlistController);
    service = module.get<WishlistService>(WishlistService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getWishlist', () => {
    it('should return empty array if no user in request', async () => {
      const result = await controller.getWishlist({ user: null });
      expect(result).toEqual([]);
      expect(service.getWishlist).not.toHaveBeenCalled();
    });

    it('should call wishlistService.getWishlist if user exists', async () => {
      const mockUser = { id: 'user-123' };
      const mockItems = [{ product_id: 'prod-1' }] as any;
      mockWishlistService.getWishlist.mockResolvedValue(mockItems);

      const result = await controller.getWishlist({ user: mockUser });

      expect(service.getWishlist).toHaveBeenCalledWith('user-123');
      expect(result).toEqual(mockItems);
    });
  });

  describe('addToWishlist', () => {
    it('should call wishlistService.addToWishlist', async () => {
      const mockUser = { id: 'user-123' };
      const mockItem = { product_id: 'prod-1' } as any;
      mockWishlistService.addToWishlist.mockResolvedValue(mockItem);

      const result = await controller.addToWishlist('prod-1', { user: mockUser });

      expect(service.addToWishlist).toHaveBeenCalledWith('user-123', 'prod-1');
      expect(result).toEqual({ ...mockItem, message: 'Añadido a tu lista de deseos' });
    });
  });

  describe('removeFromWishlist', () => {
    it('should call wishlistService.removeFromWishlist', async () => {
      const mockUser = { id: 'user-123' };
      mockWishlistService.removeFromWishlist.mockResolvedValue(undefined);

      const result = await controller.removeFromWishlist('prod-1', { user: mockUser });

      expect(service.removeFromWishlist).toHaveBeenCalledWith('user-123', 'prod-1');
      expect(result).toEqual({ message: 'Eliminado de tu lista de deseos' });
    });
  });
});
