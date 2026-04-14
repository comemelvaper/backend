import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  UseInterceptors,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { NoCacheCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { AuditInterceptor } from '../../common/interceptors/audit.interceptor';
import { BlogService } from './blog.service';
import { CreateBlogPostDto } from './dto/create-blog-post.dto';
import { UpdateBlogPostDto } from './dto/update-blog-post.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';
import type { DbBlogPost } from '../../common/interfaces/database.interfaces';

interface AuthenticatedRequest {
  user: { id: string };
}

/**
 * Admin alias controller: forwards /admin/blog/* to BlogService.
 * The frontend calls /admin/blog; the main BlogController lives at /blog.
 */
@ApiTags('Admin Blog')
@Controller('admin/blog')
@UseGuards(SupabaseAuthGuard, AdminGuard)
@UseInterceptors(NoCacheCacheControlInterceptor, AuditInterceptor)
export class AdminBlogController {
  constructor(private readonly blogService: BlogService) {}

  @Get()
  @ApiOperation({ summary: 'Listar todos los artículos (admin)' })
  @ApiResponse({ status: 200, description: 'Todos los artículos' })
  async findAll(
    @Query() pagination: PaginationDto,
  ): Promise<PaginatedResponse<DbBlogPost>> {
    return this.blogService.findAll(pagination);
  }

  @Post()
  @ApiOperation({ summary: 'Crear artículo (admin)' })
  @ApiResponse({ status: 201, description: 'Artículo creado' })
  async create(
    @Body() dto: CreateBlogPostDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<DbBlogPost & { message: string }> {
    const post = await this.blogService.create(dto, req.user.id);
    return { ...post, message: 'Artículo creado correctamente' };
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar artículo (admin)' })
  @ApiResponse({ status: 200, description: 'Artículo actualizado' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateBlogPostDto,
  ): Promise<DbBlogPost & { message: string }> {
    const post = await this.blogService.update(id, dto);
    return { ...post, message: 'Artículo actualizado' };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar artículo (admin)' })
  @ApiResponse({ status: 200, description: 'Artículo eliminado' })
  async remove(@Param('id') id: string): Promise<{ message: string }> {
    await this.blogService.remove(id);
    return { message: 'Artículo eliminado' };
  }
}
