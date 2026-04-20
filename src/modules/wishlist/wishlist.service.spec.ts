import { Test, TestingModule } from '@nestjs/testing';
import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { WishlistService } from './wishlist.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('WishlistService', () => {
  let service: WishlistService;
  let module: TestingModule;

  const makeChain = () => ({
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockResolvedValue({ data: [], error: null }),
    single: jest.fn().mockResolvedValue({ data: null, error: null }),
    maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
  });

  let mockChain: ReturnType<typeof makeChain>;
  const mockSupabaseService = { getAdminClient: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    mockChain = makeChain();
    mockSupabaseService.getAdminClient.mockReturnValue(mockChain);

    module = await Test.createTestingModule({
      providers: [WishlistService, { provide: SupabaseService, useValue: mockSupabaseService }],
    }).compile();

    service = module.get<WishlistService>(WishlistService);
  });

  afterEach(async () => {
    await module.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // ─── getWishlist ──────────────────────────────────────────────────────────

  describe('getWishlist()', () => {
    it('should return wishlist items for a user', async () => {
      const items = [{ id: 'w1', user_id: 'u1', product_id: 'p1', created_at: '2024-01-01' }];
      mockChain.order.mockResolvedValueOnce({ data: items, error: null });

      const result = await service.getWishlist('u1');

      expect(result).toEqual(items);
      expect(mockChain.from).toHaveBeenCalledWith('wishlist_items');
      expect(mockChain.eq).toHaveBeenCalledWith('user_id', 'u1');
    });

    it('should return empty array when user has no wishlist items', async () => {
      mockChain.order.mockResolvedValueOnce({ data: [], error: null });

      const result = await service.getWishlist('u-empty');

      expect(result).toEqual([]);
    });

    it('should throw InternalServerErrorException on DB error', async () => {
      mockChain.order.mockResolvedValueOnce({ data: null, error: { message: 'DB error' } });

      await expect(service.getWishlist('u1')).rejects.toThrow(InternalServerErrorException);
    });
  });

  // ─── addToWishlist ────────────────────────────────────────────────────────

  describe('addToWishlist()', () => {
    it('should add a new item to the wishlist', async () => {
      const newItem = { id: 'w1', user_id: 'u1', product_id: 'p1', created_at: '2024-01-01' };

      // First call: check if exists → null (not found)
      mockChain.single
        .mockResolvedValueOnce({ data: null, error: null })
        // Second call: insert result
        .mockResolvedValueOnce({ data: newItem, error: null });

      const result = await service.addToWishlist('u1', 'p1');

      expect(result).toEqual(newItem);
      expect(mockChain.insert).toHaveBeenCalledWith({ user_id: 'u1', product_id: 'p1' });
    });

    it('should throw ConflictException if product already in wishlist', async () => {
      mockChain.single.mockResolvedValueOnce({
        data: { id: 'w1' },
        error: null,
      });

      await expect(service.addToWishlist('u1', 'p1')).rejects.toThrow(ConflictException);
    });

    it('should throw InternalServerErrorException on insert error', async () => {
      // First: not found
      mockChain.single
        .mockResolvedValueOnce({ data: null, error: null })
        // Second: insert fails
        .mockResolvedValueOnce({ data: null, error: { message: 'Insert error' } });

      await expect(service.addToWishlist('u1', 'p1')).rejects.toThrow(InternalServerErrorException);
    });
  });

  // ─── removeFromWishlist ───────────────────────────────────────────────────

  describe('removeFromWishlist()', () => {
    it('should remove an item from the wishlist', async () => {
      // Existence check: .select().eq('user_id').eq('product_id').single() → item found
      mockChain.single.mockResolvedValueOnce({ data: { id: 'w1' }, error: null });
      // Delete chain: .delete().eq('user_id').eq('product_id') — keep chain for first 3 eq
      // calls (2 from existence + 1 from delete user_id), resolve on 4th (delete product_id).
      mockChain.eq
        .mockReturnValueOnce(mockChain) // existence: eq('user_id')
        .mockReturnValueOnce(mockChain) // existence: eq('product_id')
        .mockReturnValueOnce(mockChain) // delete: eq('user_id')
        .mockResolvedValueOnce({ error: null }); // delete: eq('product_id')

      await expect(service.removeFromWishlist('u1', 'p1')).resolves.toBeUndefined();
    });

    it('should throw NotFoundException if item not in wishlist', async () => {
      mockChain.single.mockResolvedValueOnce({ data: null, error: null });

      await expect(service.removeFromWishlist('u1', 'p-not-in-wishlist')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw InternalServerErrorException on delete error', async () => {
      // Item exists
      mockChain.single.mockResolvedValueOnce({ data: { id: 'w1' }, error: null });
      // Delete fails — override the last eq call
      mockChain.eq
        .mockReturnValueOnce(mockChain) // first eq (select user_id)
        .mockReturnValueOnce(mockChain) // second eq (select product_id)
        .mockReturnValueOnce(mockChain) // third eq (delete user_id)
        .mockResolvedValueOnce({ error: { message: 'Delete error' } }); // fourth eq (delete product_id)

      await expect(service.removeFromWishlist('u1', 'p1')).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });
});
