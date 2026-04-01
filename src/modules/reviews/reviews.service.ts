import {
  Injectable,
  InternalServerErrorException,
  ConflictException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { CreateReviewDto } from './dto/create-review.dto';

export interface ProductReview {
  id: string;
  product_id: string;
  user_id: string;
  rating: number;
  comment: string | null;
  photos: string[] | null;
  created_at: string;
  user_name: string | null;
}

@Injectable()
export class ReviewsService {
  private readonly logger = new Logger(ReviewsService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  async getReviewsByProduct(productId: string): Promise<ProductReview[]> {
    const client = this.supabaseService.getAdminClient();

    const { data, error } = await client
      .from('product_reviews')
      .select(
        'id, product_id, user_id, rating, comment, photos, created_at, user_name',
      )
      .eq('product_id', productId)
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);
    return (data as ProductReview[]) ?? [];
  }

  async submitReview(
    productId: string,
    userId: string,
    dto: CreateReviewDto,
    userName?: string,
  ): Promise<ProductReview> {
    const client = this.supabaseService.getAdminClient();

    // Enforce one review per user per product
    const { data: existing } = await client
      .from('product_reviews')
      .select('id')
      .eq('product_id', productId)
      .eq('user_id', userId)
      .single();

    if (existing) {
      throw new ConflictException('Ya enviaste una reseña para este producto');
    }

    const insertData: Record<string, unknown> = {
      product_id: productId,
      user_id: userId,
      rating: dto.rating,
    };
    if (dto.comment) insertData.comment = dto.comment;
    if (dto.photos && dto.photos.length > 0) insertData.photos = dto.photos;
    if (userName) insertData.user_name = userName;

    const { data, error } = await client
      .from('product_reviews')
      .insert(insertData)
      .select(
        'id, product_id, user_id, rating, comment, photos, created_at, user_name',
      )
      .single();

    if (error) throw new InternalServerErrorException(error.message);

    this.logger.log(
      `Review submitted: productId=${productId}, userId=${userId}, rating=${dto.rating}`,
    );
    return data as ProductReview;
  }

  async getUserReviewForProduct(
    productId: string,
    userId: string,
  ): Promise<ProductReview> {
    const client = this.supabaseService.getAdminClient();

    const { data, error } = await client
      .from('product_reviews')
      .select(
        'id, product_id, user_id, rating, comment, photos, created_at, user_name',
      )
      .eq('product_id', productId)
      .eq('user_id', userId)
      .single();

    if (error || !data) {
      throw new NotFoundException(
        'No encontramos una reseña tuya para este producto',
      );
    }

    return data as ProductReview;
  }
}
