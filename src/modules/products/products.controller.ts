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
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ProductsFacade } from './products.facade';
import { ProductsService } from './products.service';
import type { Product } from './entities/product.entity';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { PaginationDto } from '../../common/dto/pagination.dto';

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
  ) {}

  @Get()
  @ApiOperation({ summary: 'Listar productos con paginación' })
  @ApiResponse({ status: 200, description: 'Lista de productos paginada' })
  async findAll(@Query() pagination: PaginationDto) {
    return this.productsService.findAllPaginated(pagination);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener un producto por ID' })
  @ApiResponse({ status: 200, description: 'Producto encontrado' })
  async findOne(@Param('id') id: string): Promise<Product> {
    return this.productsFacade.getProductById(id);
  }

  @Post()
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Crear un producto (Admin)' })
  @ApiResponse({ status: 201, description: 'Producto creado' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async create(@Body() product: Partial<Product>): Promise<Product> {
    return this.productsService.create(product);
  }

  @Patch(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Actualizar un producto (Admin)' })
  @ApiResponse({ status: 200, description: 'Producto actualizado' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async update(
    @Param('id') id: string,
    @Body() product: Partial<Product>,
  ): Promise<Product> {
    return this.productsService.update(id, product);
  }

  @Delete(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Eliminar un producto (Admin)' })
  @ApiResponse({ status: 200, description: 'Producto eliminado' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async remove(@Param('id') id: string): Promise<void> {
    return this.productsService.remove(id);
  }
}
