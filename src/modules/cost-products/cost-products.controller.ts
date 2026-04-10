import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CostProductResponse,
  CostProductsService,
} from './cost-products.service';
import { CreateCostProductDto } from './dto/create-cost-product.dto';
import { UpdateCostProductDto } from './dto/update-cost-product.dto';
import { AdminGuard, SupabaseAuthGuard } from '../auth/guards/auth.guard';

/**
 * @controller CostProductsController
 * @description CRUD del catálogo de productos usados por la calculadora de presupuestos
 * (distinto del catálogo de la tienda).
 */
@ApiTags('CostProducts')
@Controller('cost-products')
@UseGuards(SupabaseAuthGuard, AdminGuard)
export class CostProductsController {
  constructor(private readonly costProductsService: CostProductsService) {}

  @Get()
  @ApiOperation({ summary: 'Listar productos de la calculadora (admin)' })
  @ApiResponse({ status: 200, description: 'Lista de productos' })
  async findAll(): Promise<CostProductResponse[]> {
    return this.costProductsService.findAll();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Obtener un producto de la calculadora por id (admin)',
  })
  @ApiResponse({ status: 200, description: 'Producto' })
  async findOne(@Param('id') id: string): Promise<CostProductResponse> {
    return this.costProductsService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Crear producto de la calculadora (admin)' })
  @ApiResponse({ status: 201, description: 'Producto creado' })
  async create(
    @Body() dto: CreateCostProductDto,
  ): Promise<CostProductResponse> {
    return this.costProductsService.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar producto de la calculadora (admin)' })
  @ApiResponse({ status: 200, description: 'Producto actualizado' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateCostProductDto,
  ): Promise<CostProductResponse> {
    return this.costProductsService.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar producto de la calculadora (admin)' })
  @ApiResponse({ status: 200, description: 'Producto eliminado' })
  async remove(@Param('id') id: string): Promise<{ message: string }> {
    await this.costProductsService.remove(id);
    return { message: 'Producto eliminado' };
  }
}
