import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ProductsService } from './products.service';
import { PublicCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import {
  sanitizeProduct,
  sanitizeProducts,
  SanitizedProduct,
} from '../../common/utils/sanitize-response';
import { ProductFilterDto } from './dto/product-filter.dto';
import type { PaginatedResponse } from '../../common/dto/pagination.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

/**
 * @controller ProductsController
 * @description Gestión del catálogo de productos.
 */
@ApiTags('Products')
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @UseInterceptors(PublicCacheControlInterceptor)
  @Throttle({ short: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: 'Listar productos (paginado, filtros)' })
  @ApiResponse({ status: 200, description: 'Catálogo de productos' })
  async findAllPaginated(
    @Query() filter: ProductFilterDto,
  ): Promise<PaginatedResponse<SanitizedProduct>> {
    const result = await this.productsService.findAllPaginated(filter);
    return {
      data: sanitizeProducts(result.data),
      meta: result.meta,
    };
  }

  @Get('bestsellers')
  @UseInterceptors(PublicCacheControlInterceptor)
  @Throttle({ short: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: 'Obtener los productos más vendidos' })
  @ApiResponse({ status: 200, description: 'Lista de bestsellers' })
  async getBestsellers(
    @Query('limit') limit?: string,
  ): Promise<SanitizedProduct[]> {
    const parsedLimit = limit ? Math.min(parseInt(limit, 10) || 6, 20) : 6;
    const products = await this.productsService.getBestsellers(parsedLimit);
    return sanitizeProducts(products);
  }

  @Get(':id')
  @UseInterceptors(PublicCacheControlInterceptor)
  @Throttle({ short: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: 'Obtener un producto por ID' })
  @ApiResponse({ status: 200, description: 'Detalle del producto' })
  async findOne(@Param('id') id: string): Promise<SanitizedProduct> {
    const product = await this.productsService.findOne(id);
    return sanitizeProduct(product);
  }

  @Get('slug/:slug')
  @UseInterceptors(PublicCacheControlInterceptor)
  @Throttle({ short: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: 'Obtener un producto por slug' })
  @ApiResponse({ status: 200, description: 'Detalle del producto' })
  async findBySlug(@Param('slug') slug: string): Promise<SanitizedProduct> {
    const product = await this.productsService.findBySlug(slug);
    return sanitizeProduct(product);
  }

  @Post()
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Crear producto (admin)' })
  @ApiResponse({ status: 201, description: 'Producto creado' })
  async create(
    @Body() product: CreateProductDto,
  ): Promise<SanitizedProduct & { message: string }> {
    const created = await this.productsService.create(product);
    return {
      ...sanitizeProduct(created),
      message: 'Producto creado correctamente',
    };
  }

  @Put(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Actualizar producto via PUT (admin)' })
  @ApiResponse({ status: 200, description: 'Producto actualizado' })
  async update(
    @Param('id') id: string,
    @Body() product: UpdateProductDto,
  ): Promise<SanitizedProduct & { message: string }> {
    const updated = await this.productsService.update(id, product);
    return { ...sanitizeProduct(updated), message: 'Producto actualizado' };
  }

  @Patch(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Actualizar producto via PATCH (admin)' })
  @ApiResponse({ status: 200, description: 'Producto actualizado' })
  async partialUpdate(
    @Param('id') id: string,
    @Body() product: UpdateProductDto,
  ): Promise<SanitizedProduct & { message: string }> {
    const updated = await this.productsService.update(id, product);
    return { ...sanitizeProduct(updated), message: 'Producto actualizado' };
  }

  @Patch(':id/bestseller')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({
    summary: 'Marcar o desmarcar producto como bestseller (admin)',
  })
  @ApiResponse({ status: 200, description: 'Estado de bestseller actualizado' })
  async setBestseller(
    @Param('id') id: string,
    @Body('is_bestseller') isBestseller: boolean,
  ): Promise<SanitizedProduct & { message: string }> {
    const updated = await this.productsService.setBestseller(id, isBestseller);
    return {
      ...sanitizeProduct(updated),
      message: isBestseller
        ? 'Producto marcado como bestseller'
        : 'Producto desmarcado como bestseller',
    };
  }

  @Delete(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Eliminar producto (admin)' })
  @ApiResponse({ status: 200, description: 'Producto eliminado' })
  async remove(@Param('id') id: string): Promise<{ message: string }> {
    await this.productsService.remove(id);
    return { message: 'Producto eliminado' };
  }
}
