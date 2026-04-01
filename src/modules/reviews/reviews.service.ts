import {
  Injectable,
  InternalServerErrorException,
  ConflictException,
  NotFoundException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { CreateReviewDto, AdminReplyDto } from './dto/create-review.dto';

export interface ProductReview {
  id: string;
  product_id: string;
  user_id: string;
  rating: number;
  comment: string | null;
  photos: string[] | null;
  is_approved: boolean;
  admin_reply: string | null;
  created_at: string;
  user_name: string | null;
}

export interface AdminReview extends ProductReview {
  product_name: string | null;
}

/** Helper: map a raw Supabase row (with joined relations) to ProductReview */
function mapToProductReview(row: unknown): ProductReview {
  const r = row as Record<string, unknown>;
  const profile = r['profiles'] as { full_name: string | null } | null;
  return {
    id: r['id'] as string,
    product_id: r['product_id'] as string,
    user_id: r['user_id'] as string,
    rating: r['rating'] as number,
    comment: (r['comment'] as string | null) ?? null,
    photos: (r['photos'] as string[] | null) ?? null,
    is_approved: r['is_approved'] as boolean,
    admin_reply: (r['admin_reply'] as string | null) ?? null,
    created_at: r['created_at'] as string,
    user_name: profile?.full_name ?? null,
  };
}

const REVIEW_SELECT = `
  id, product_id, user_id, rating, comment, photos, is_approved, admin_reply, created_at,
  profiles!product_reviews_user_id_fkey(full_name)
`.trim();

@Injectable()
export class ReviewsService {
  private readonly logger = new Logger(ReviewsService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  // ─── Public ────────────────────────────────────────────────────────────────

  async getReviewsByProduct(productId: string): Promise<ProductReview[]> {
    const client = this.supabaseService.getAdminClient();

    const { data, error } = await client
      .from('product_reviews')
      .select(REVIEW_SELECT)
      .eq('product_id', productId)
      .eq('is_approved', true)
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);
    return ((data as unknown[]) ?? []).map(mapToProductReview);
  }

  // ─── Authenticated ─────────────────────────────────────────────────────────

  async getMyReviews(userId: string): Promise<ProductReview[]> {
    const client = this.supabaseService.getAdminClient();

    const { data, error } = await client
      .from('product_reviews')
      .select(REVIEW_SELECT)
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);
    return ((data as unknown[]) ?? []).map(mapToProductReview);
  }

  async createReview(
    userId: string,
    dto: CreateReviewDto,
  ): Promise<ProductReview> {
    const client = this.supabaseService.getAdminClient();

    // Enforce one review per user per product
    const { data: existing } = await client
      .from('product_reviews')
      .select('id')
      .eq('product_id', dto.productId)
      .eq('user_id', userId)
      .maybeSingle();

    if (existing) {
      throw new ConflictException('Ya enviaste una reseña para este producto');
    }

    const insertData: Record<string, unknown> = {
      product_id: dto.productId,
      user_id: userId,
      rating: dto.rating,
    };
    if (dto.comment !== undefined) insertData['comment'] = dto.comment;
    if (dto.photos && dto.photos.length > 0) insertData['photos'] = dto.photos;

    const { data, error } = await client
      .from('product_reviews')
      .insert(insertData)
      .select(REVIEW_SELECT)
      .single();

    if (error) throw new InternalServerErrorException(error.message);

    this.logger.log(
      `Review created: productId=${dto.productId}, userId=${userId}, rating=${dto.rating}`,
    );
    return mapToProductReview(data);
  }

  async deleteMyReview(reviewId: string, userId: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();

    const { data: existing, error: fetchError } = await client
      .from('product_reviews')
      .select('id, user_id')
      .eq('id', reviewId)
      .maybeSingle();

    if (fetchError) throw new InternalServerErrorException(fetchError.message);
    if (!existing) throw new NotFoundException('Reseña no encontrada');

    const review = existing as { user_id: string };
    if (review.user_id !== userId) {
      throw new ForbiddenException(
        'No podés eliminar una reseña que no es tuya',
      );
    }

    const { error } = await client
      .from('product_reviews')
      .delete()
      .eq('id', reviewId);

    if (error) throw new InternalServerErrorException(error.message);
    this.logger.log(`Review deleted: id=${reviewId}, userId=${userId}`);
  }

  // ─── Admin ──────────────────────────────────────────────────────────────────

  async getAllReviews(): Promise<AdminReview[]> {
    const client = this.supabaseService.getAdminClient();

    const { data, error } = await client
      .from('product_reviews')
      .select(
        `${REVIEW_SELECT}, products!product_reviews_product_id_fkey(name)`,
      )
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);

    return ((data as unknown[]) ?? []).map((row: unknown) => {
      const r = row as Record<string, unknown>;
      const product = r['products'] as { name: string | null } | null;
      return {
        ...mapToProductReview(row),
        product_name: product?.name ?? null,
      };
    });
  }

  async approveReview(reviewId: string): Promise<ProductReview> {
    const client = this.supabaseService.getAdminClient();

    const { data, error } = await client
      .from('product_reviews')
      .update({ is_approved: true })
      .eq('id', reviewId)
      .select(REVIEW_SELECT)
      .maybeSingle();

    if (error) throw new InternalServerErrorException(error.message);
    if (!data) throw new NotFoundException('Reseña no encontrada');

    this.logger.log(`Review approved: id=${reviewId}`);
    return mapToProductReview(data);
  }

  async replyToReview(
    reviewId: string,
    dto: AdminReplyDto,
  ): Promise<ProductReview> {
    const client = this.supabaseService.getAdminClient();

    const { data, error } = await client
      .from('product_reviews')
      .update({ admin_reply: dto.reply })
      .eq('id', reviewId)
      .select(REVIEW_SELECT)
      .maybeSingle();

    if (error) throw new InternalServerErrorException(error.message);
    if (!data) throw new NotFoundException('Reseña no encontrada');

    this.logger.log(`Admin replied to review: id=${reviewId}`);
    return mapToProductReview(data);
  }

  async adminDeleteReview(reviewId: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();

    const { data: existing, error: fetchError } = await client
      .from('product_reviews')
      .select('id')
      .eq('id', reviewId)
      .maybeSingle();

    if (fetchError) throw new InternalServerErrorException(fetchError.message);
    if (!existing) throw new NotFoundException('Reseña no encontrada');

    const { error } = await client
      .from('product_reviews')
      .delete()
      .eq('id', reviewId);

    if (error) throw new InternalServerErrorException(error.message);
    this.logger.log(`Review deleted by admin: id=${reviewId}`);
  }
}
