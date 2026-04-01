import {
  Injectable,
  InternalServerErrorException,
  ConflictException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';

export interface WishlistItem {
  id: string;
  user_id: string;
  product_id: string;
  created_at: string;
}

@Injectable()
export class WishlistService {
  private readonly logger = new Logger(WishlistService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  async getWishlist(userId: string): Promise<WishlistItem[]> {
    const client = this.supabaseService.getAdminClient();

    const { data, error } = await client
      .from('wishlist_items')
      .select('id, user_id, product_id, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);
    return (data as WishlistItem[]) ?? [];
  }

  async addToWishlist(
    userId: string,
    productId: string,
  ): Promise<WishlistItem> {
    const client = this.supabaseService.getAdminClient();

    // Check if already in wishlist
    const { data: existing } = await client
      .from('wishlist_items')
      .select('id')
      .eq('user_id', userId)
      .eq('product_id', productId)
      .single();

    if (existing) {
      throw new ConflictException('El producto ya está en tu lista de deseos');
    }

    const { data, error } = await client
      .from('wishlist_items')
      .insert({ user_id: userId, product_id: productId })
      .select('id, user_id, product_id, created_at')
      .single();

    if (error) throw new InternalServerErrorException(error.message);

    this.logger.log(
      `Wishlist item added: userId=${userId}, productId=${productId}`,
    );
    return data as WishlistItem;
  }

  async removeFromWishlist(userId: string, productId: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();

    const { data: existing } = await client
      .from('wishlist_items')
      .select('id')
      .eq('user_id', userId)
      .eq('product_id', productId)
      .single();

    if (!existing) {
      throw new NotFoundException('El producto no está en tu lista de deseos');
    }

    const { error } = await client
      .from('wishlist_items')
      .delete()
      .eq('user_id', userId)
      .eq('product_id', productId);

    if (error) throw new InternalServerErrorException(error.message);

    this.logger.log(
      `Wishlist item removed: userId=${userId}, productId=${productId}`,
    );
  }
}
