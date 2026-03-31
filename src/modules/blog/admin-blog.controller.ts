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
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { BlogService } from './blog.service';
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
    @Body() post: Partial<DbBlogPost>,
    @Req() req: AuthenticatedRequest,
  ): Promise<DbBlogPost> {
    return this.blogService.create(post, req.user.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar artículo (admin)' })
  @ApiResponse({ status: 200, description: 'Artículo actualizado' })
  async update(
    @Param('id') id: string,
    @Body() post: Partial<DbBlogPost>,
  ): Promise<DbBlogPost> {
    return this.blogService.update(id, post);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar artículo (admin)' })
  @ApiResponse({ status: 200, description: 'Artículo eliminado' })
  async remove(@Param('id') id: string): Promise<void> {
    return this.blogService.remove(id);
  }
}
