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
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { PortfolioService } from './portfolio.service';
import { CreatePortfolioItemDto } from './dto/create-portfolio-item.dto';
import { UpdatePortfolioItemDto } from './dto/update-portfolio-item.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';
import type { DbPortfolioItem } from '../../common/interfaces/database.interfaces';

/**
 * Admin alias controller: forwards /admin/portfolio/* to PortfolioService.
 * The frontend calls /admin/portfolio; the main PortfolioController lives at /portfolio.
 */
@ApiTags('Admin Portfolio')
@Controller('admin/portfolio')
@UseGuards(SupabaseAuthGuard, AdminGuard)
export class AdminPortfolioController {
  constructor(private readonly portfolioService: PortfolioService) {}

  @Get()
  @ApiOperation({ summary: 'Listar todo el portfolio (admin)' })
  @ApiResponse({ status: 200, description: 'Todo el portfolio' })
  async findAll(
    @Query() pagination: PaginationDto,
  ): Promise<PaginatedResponse<DbPortfolioItem>> {
    return this.portfolioService.findAll(pagination);
  }

  @Post()
  @ApiOperation({ summary: 'Crear item de portfolio (admin)' })
  @ApiResponse({ status: 201, description: 'Item creado' })
  async create(
    @Body() dto: CreatePortfolioItemDto,
  ): Promise<DbPortfolioItem & { message: string }> {
    const item = await this.portfolioService.create(dto);
    return { ...item, message: 'Elemento de portfolio creado' };
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar item de portfolio (admin)' })
  @ApiResponse({ status: 200, description: 'Item actualizado' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdatePortfolioItemDto,
  ): Promise<DbPortfolioItem & { message: string }> {
    const item = await this.portfolioService.update(id, dto);
    return { ...item, message: 'Elemento de portfolio actualizado' };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar item de portfolio (admin)' })
  @ApiResponse({ status: 200, description: 'Item eliminado' })
  async remove(@Param('id') id: string): Promise<{ message: string }> {
    await this.portfolioService.remove(id);
    return { message: 'Elemento de portfolio eliminado' };
  }
}
