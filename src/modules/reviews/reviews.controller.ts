import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { NoCacheCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { ReviewsService, ProductReview, AdminReview } from './reviews.service';
import { CreateReviewDto, AdminReplyDto } from './dto/create-review.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';

interface AuthenticatedRequest {
  user: {
    id: string;
    email?: string;
  };
}

// ─── Public controller ───────────────────────────────────────────────────────

@ApiTags('Reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  /**
   * GET /reviews/product/:productId
   * Devuelve las reseñas aprobadas de un producto con el nombre del usuario.
   */
  @Get('product/:productId')
  @ApiOperation({
    summary: 'Obtener reseñas aprobadas de un producto (público)',
  })
  @ApiResponse({ status: 200, description: 'Lista de reseñas del producto' })
  async getProductReviews(
    @Param('productId') productId: string,
  ): Promise<ProductReview[]> {
    return this.reviewsService.getReviewsByProduct(productId);
  }

  /**
   * GET /reviews/my
   * Devuelve todas las reseñas del usuario autenticado.
   */
  @Get('my')
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Obtener mis reseñas' })
  @ApiResponse({ status: 200, description: 'Reseñas del usuario autenticado' })
  async getMyReviews(
    @Req() req: AuthenticatedRequest,
  ): Promise<ProductReview[]> {
    return this.reviewsService.getMyReviews(req.user.id);
  }

  /**
   * POST /reviews
   * Crear una reseña. Body: { productId, rating, comment?, photos? }
   */
  @Post()
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Crear una reseña para un producto' })
  @ApiResponse({ status: 201, description: 'Reseña creada correctamente' })
  async createReview(
    @Body() dto: CreateReviewDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProductReview & { message: string }> {
    const review = await this.reviewsService.createReview(req.user.id, dto);
    return {
      ...review,
      message: '¡Reseña enviada! Será revisada antes de publicarse.',
    };
  }

  /**
   * DELETE /reviews/:id
   * Eliminar la propia reseña. Verifica que pertenezca al usuario.
   */
  @Delete(':id')
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Eliminar una reseña propia' })
  @ApiResponse({ status: 200, description: 'Reseña eliminada' })
  async deleteMyReview(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ message: string }> {
    await this.reviewsService.deleteMyReview(id, req.user.id);
    return { message: 'Reseña eliminada correctamente' };
  }
}

// ─── Admin controller ────────────────────────────────────────────────────────

@ApiTags('Admin — Reviews')
@Controller('admin/reviews')
@UseGuards(SupabaseAuthGuard, AdminGuard)
@UseInterceptors(NoCacheCacheControlInterceptor)
export class AdminReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  /**
   * GET /admin/reviews
   * Devuelve todas las reseñas con info del producto y usuario.
   */
  @Get()
  @ApiOperation({ summary: '[Admin] Obtener todas las reseñas' })
  @ApiResponse({ status: 200, description: 'Lista completa de reseñas' })
  async getAllReviews(): Promise<AdminReview[]> {
    return this.reviewsService.getAllReviews();
  }

  /**
   * PUT /admin/reviews/:id/approve
   * Aprobar una reseña (is_approved = true).
   */
  @Put(':id/approve')
  @ApiOperation({ summary: '[Admin] Aprobar una reseña' })
  @ApiResponse({ status: 200, description: 'Reseña aprobada' })
  async approveReview(
    @Param('id') id: string,
  ): Promise<ProductReview & { message: string }> {
    const review = await this.reviewsService.approveReview(id);
    return { ...review, message: 'Reseña aprobada y publicada' };
  }

  /**
   * PUT /admin/reviews/:id/reply
   * Responder a una reseña. Body: { reply: string }
   */
  @Put(':id/reply')
  @ApiOperation({ summary: '[Admin] Responder a una reseña' })
  @ApiResponse({ status: 200, description: 'Respuesta guardada' })
  async replyToReview(
    @Param('id') id: string,
    @Body() dto: AdminReplyDto,
  ): Promise<ProductReview & { message: string }> {
    const review = await this.reviewsService.replyToReview(id, dto);
    return { ...review, message: 'Respuesta enviada correctamente' };
  }

  /**
   * DELETE /admin/reviews/:id
   * Eliminar cualquier reseña (sin verificar propietario).
   */
  @Delete(':id')
  @ApiOperation({ summary: '[Admin] Eliminar cualquier reseña' })
  @ApiResponse({ status: 200, description: 'Reseña eliminada por admin' })
  async deleteReview(@Param('id') id: string): Promise<{ message: string }> {
    await this.reviewsService.adminDeleteReview(id);
    return { message: 'Reseña eliminada' };
  }
}
