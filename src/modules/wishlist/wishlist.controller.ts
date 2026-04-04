import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Req,
  UseGuards,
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
  ): Promise<WishlistItem & { message: string }> {
    const item = await this.wishlistService.addToWishlist(
      req.user!.id,
      productId,
    );
    return { ...item, message: 'Añadido a tu lista de deseos' };
  }

  @Delete(':productId')
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Eliminar producto de la lista de deseos' })
  @ApiResponse({
    status: 200,
    description: 'Producto eliminado de la lista de deseos',
  })
  async removeFromWishlist(
    @Param('productId') productId: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ message: string }> {
    await this.wishlistService.removeFromWishlist(req.user!.id, productId);
    return { message: 'Eliminado de tu lista de deseos' };
  }
}
