import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { CategoriesService, Category } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { PublicCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';

@ApiTags('Categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @UseInterceptors(PublicCacheControlInterceptor)
  @ApiOperation({ summary: 'Listar todas las categorías' })
  @ApiResponse({ status: 200, description: 'Lista de categorías' })
  async findAll(): Promise<Category[]> {
    return this.categoriesService.findAll();
  }

  @Get(':slug')
  @UseInterceptors(PublicCacheControlInterceptor)
  @ApiOperation({ summary: 'Obtener una categoría por slug' })
  @ApiResponse({ status: 200, description: 'Categoría encontrada' })
  async findOne(@Param('slug') slug: string): Promise<Category> {
    return this.categoriesService.findOne(slug);
  }

  @Post()
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Crear una categoría (Admin)' })
  @ApiResponse({ status: 201, description: 'Categoría creada' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async create(
    @Body() dto: CreateCategoryDto,
  ): Promise<Category> {
    return this.categoriesService.create(
      dto.name,
      dto.background_image_url,
      dto.description,
      dto.image_url,
    );
  }

  @Patch(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Actualizar una categoría (Admin)' })
  @ApiResponse({ status: 200, description: 'Categoría actualizada' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
  ): Promise<Category> {
    return this.categoriesService.update(id, dto);
  }

  @Post(':id/unlink-products')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({
    summary: 'Desvincular todos los productos de una categoría (Admin)',
  })
  @ApiResponse({ status: 200, description: 'Productos desvinculados' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async unlinkProducts(
    @Param('id') id: string,
  ): Promise<{ unlinked: number }> {
    return this.categoriesService.unlinkProducts(id);
  }

  @Delete(':slug')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Eliminar una categoría (Admin)' })
  @ApiResponse({ status: 200, description: 'Categoría eliminada' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async remove(@Param('slug') slug: string): Promise<{ message: string }> {
    await this.categoriesService.remove(slug);
    return { message: 'Categoría eliminada' };
  }
}
