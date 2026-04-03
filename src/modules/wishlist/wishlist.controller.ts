import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  Header,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { WishlistService, WishlistItem } from './wishlist.service';
import { SupabaseAuthGuard, SoftAuthGuard } from '../auth/guards/auth.guard';

interface AuthenticatedRequest {
  user: {
    id: string;
  } | null;
}

@ApiTags('Wishlist')
@Controller('wishlist')
export class WishlistController {
  constructor(private readonly wishlistService: WishlistService) {}

  @Get()
  @UseGuards(SoftAuthGuard)
  @Header('Cache-Control', 'private, max-age=5, stale-while-revalidate=10')
  @ApiOperation({ summary: 'Obtener lista de deseos del usuario' })
  @ApiResponse({ status: 200, description: 'Lista de deseos del usuario' })
  async getWishlist(@Req() req: AuthenticatedRequest): Promise<WishlistItem[]> {
    if (!req.user) return [];
    return this.wishlistService.getWishlist(req.user.id);
  }

  @Post()
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Agregar producto a la lista de deseos' })
  @ApiResponse({
    status: 201,
    description: 'Producto agregado a la lista de deseos',
  })
  async addToWishlist(
    @Body('product_id') productId: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<WishlistItem> {
    return this.wishlistService.addToWishlist(req.user!.id, productId);
  }

  @Delete(':productId')
  @UseGuards(SupabaseAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar producto de la lista de deseos' })
  @ApiResponse({
    status: 204,
    description: 'Producto eliminado de la lista de deseos',
  })
  async removeFromWishlist(
    @Param('productId') productId: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<void> {
    return this.wishlistService.removeFromWishlist(req.user!.id, productId);
  }
}
