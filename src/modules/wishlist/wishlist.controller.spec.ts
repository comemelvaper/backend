import { Test, TestingModule } from '@nestjs/testing';
import { WishlistController } from './wishlist.controller';
import { WishlistService } from './wishlist.service';
import { SupabaseAuthGuard, SoftAuthGuard } from '../auth/guards/auth.guard';
import { AuthService } from '../auth/auth.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('WishlistController', () => {
  let controller: WishlistController;
  let service: WishlistService;

  const mockWishlistService = {
    getWishlist: jest.fn().mockResolvedValue([{ id: '1', product_id: 'p1' }]),
    addToWishlist: jest.fn().mockResolvedValue({ id: '1', product_id: 'p1' }),
    removeFromWishlist: jest.fn().mockResolvedValue({ success: true }),
  };

  const mockGuard = {
    canActivate: jest.fn(() => true),
  };

  const mockAuthService = { validateSession: jest.fn() };
  const mockSupabaseService = { getAdminClient: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [WishlistController],
      providers: [
        { provide: WishlistService, useValue: mockWishlistService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: SupabaseService, useValue: mockSupabaseService },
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

  it('getWishlist should return [] if no user', async () => {
    const result = await controller.getWishlist({ user: null });
    expect(result).toEqual([]);
  });

  it('getWishlist should call service if user exists', async () => {
    const result = await controller.getWishlist({ user: { id: 'u1' } });
    expect(service.getWishlist).toHaveBeenCalledWith('u1');
    expect(result).toHaveLength(1);
  });
});
