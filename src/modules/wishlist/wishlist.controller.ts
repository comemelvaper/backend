import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  Header,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { WishlistService, WishlistItem } from './wishlist.service';
import { SupabaseAuthGuard } from '../auth/guards/auth.guard';

interface AuthenticatedRequest {
  user: {
    id: string;
  };
}

@ApiTags('Wishlist')
@Controller('wishlist')
@UseGuards(SupabaseAuthGuard)
export class WishlistController {
  constructor(private readonly wishlistService: WishlistService) {}

  @Get()
  @Header('Cache-Control', 'private, max-age=5, stale-while-revalidate=10')
  @ApiOperation({ summary: 'Obtener lista de deseos del usuario' })
  @ApiResponse({ status: 200, description: 'Lista de deseos del usuario' })
  async getWishlist(@Req() req: AuthenticatedRequest): Promise<WishlistItem[]> {
    return this.wishlistService.getWishlist(req.user.id);
  }

  @Post(':productId')
  @ApiOperation({ summary: 'Agregar producto a la lista de deseos' })
  @ApiResponse({
    status: 201,
    description: 'Producto agregado a la lista de deseos',
  })
  async addToWishlist(
    @Param('productId') productId: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<WishlistItem> {
    return this.wishlistService.addToWishlist(req.user.id, productId);
  }

  @Delete(':productId')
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
    return this.wishlistService.removeFromWishlist(req.user.id, productId);
  }
}
