import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ReviewsService, ProductReview } from './reviews.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { SupabaseAuthGuard } from '../auth/guards/auth.guard';

interface AuthenticatedRequest {
  user: {
    id: string;
    email?: string;
  };
}

@ApiTags('Reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Get(':productId')
  @ApiOperation({ summary: 'Obtener reseñas de un producto (público)' })
  @ApiResponse({ status: 200, description: 'Lista de reseñas del producto' })
  async getReviews(
    @Param('productId') productId: string,
  ): Promise<ProductReview[]> {
    return this.reviewsService.getReviewsByProduct(productId);
  }

  @Post(':productId')
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Enviar una reseña para un producto' })
  @ApiResponse({ status: 201, description: 'Reseña enviada correctamente' })
  async submitReview(
    @Param('productId') productId: string,
    @Body() dto: CreateReviewDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProductReview> {
    return this.reviewsService.submitReview(
      productId,
      req.user.id,
      dto,
      req.user.email,
    );
  }

  @Get(':productId/mine')
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Obtener la reseña del usuario para un producto' })
  @ApiResponse({
    status: 200,
    description: 'Reseña del usuario para el producto',
  })
  async getMyReview(
    @Param('productId') productId: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProductReview> {
    return this.reviewsService.getUserReviewForProduct(productId, req.user.id);
  }
}
