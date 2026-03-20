import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  UseInterceptors,
  Inject,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import {
  CacheInterceptor,
  CacheTTL,
  CACHE_MANAGER,
} from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { ProductsFacade } from './products.facade';
import { ProductsService } from './products.service';
import type { Product } from './entities/product.entity';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { PaginationDto, PaginatedResponse } from '../../common/dto/pagination.dto';
import {
  sanitizeProduct,
  sanitizeProducts,
} from '../../common/utils/sanitize-response';
import {
  PublicCacheControlInterceptor,
  NoCacheCacheControlInterceptor,
} from '../../common/interceptors/cache-control.interceptor';

const PRODUCTS_CACHE_PREFIX = 'products:';

/**
 * @controller ProductsController
 * @description CRUD de productos usando ProductsFacade para lectura y ProductsService para escritura.
 */
@ApiTags('Products')
@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsFacade: ProductsFacade,
    private readonly productsService: ProductsService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  @Get()
  @UseInterceptors(CacheInterceptor, PublicCacheControlInterceptor)
  @CacheTTL(60_000)
  @ApiOperation({ summary: 'Listar productos con paginación' })
  @ApiResponse({ status: 200, description: 'Lista de productos paginada' })
  async findAll(@Query() pagination: PaginationDto): Promise<PaginatedResponse<Product>> {
    const result = await this.productsService.findAllPaginated(pagination);
    return { ...result, data: (sanitizeProducts(result.data) as unknown) as Product[] };
  }

  @Get(':id')
  @UseInterceptors(CacheInterceptor, PublicCacheControlInterceptor)
  @CacheTTL(300_000) // 5 minutes in ms
  @ApiOperation({ summary: 'Obtener un producto por ID' })
  @ApiResponse({ status: 200, description: 'Producto encontrado' })
  async findOne(@Param('id') id: string): Promise<Product> {
    const product = await this.productsFacade.getProductById(id);
    return (sanitizeProduct(product) as unknown) as Product;
  }

  @Post()
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @UseInterceptors(NoCacheCacheControlInterceptor)
  @ApiOperation({ summary: 'Crear un producto (Admin)' })
  @ApiResponse({ status: 201, description: 'Producto creado' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async create(@Body() product: CreateProductDto): Promise<Product> {
    const created = await this.productsService.create(product);
    await this.invalidateProductsCache();
    return created;
  }

  @Patch(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @UseInterceptors(NoCacheCacheControlInterceptor)
  @ApiOperation({ summary: 'Actualizar un producto (Admin)' })
  @ApiResponse({ status: 200, description: 'Producto actualizado' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async update(
    @Param('id') id: string,
    @Body() product: UpdateProductDto,
  ): Promise<Product> {
    const updated = await this.productsService.update(id, product);
    await this.invalidateProductsCache();
    return updated;
  }

  @Delete(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @UseInterceptors(NoCacheCacheControlInterceptor)
  @ApiOperation({ summary: 'Eliminar un producto (Admin)' })
  @ApiResponse({ status: 200, description: 'Producto eliminado' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async remove(@Param('id') id: string): Promise<void> {
    await this.productsService.remove(id);
    await this.invalidateProductsCache();
  }

  /**
   * Invalidates all product-related cache entries.
   * Tries multiple strategies for compatibility across cache-manager versions.
   */
  private async invalidateProductsCache(): Promise<void> {
    try {
      const mgr = this.cacheManager as unknown as {
        reset?: () => Promise<void>;
        store?: { clear?: () => Promise<void>; keys?: () => Promise<string[]> };
        del: (key: string) => Promise<void>;
      };
      // Strategy 1: cache-manager v5+ reset()
      if (typeof mgr.reset === 'function') {
        await mgr.reset();
        return;
      }
      // Strategy 2: store.clear()
      if (typeof mgr.store?.clear === 'function') {
        await mgr.store.clear();
        return;
      }
      // Strategy 3: del known keys
      const keys =
        typeof mgr.store?.keys === 'function' ? await mgr.store.keys() : [];
      for (const key of keys) {
        await mgr.del(key);
      }
    } catch {
      // Cache invalidation failure is non-critical — next TTL expiry clears it
    }
  }
}
