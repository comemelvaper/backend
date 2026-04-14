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
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { NoCacheCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { AuditInterceptor } from '../../common/interceptors/audit.interceptor';
import { PortfolioService } from './portfolio.service';
import { SocialSyncService } from './social-sync.service';
import { CreatePortfolioItemDto } from './dto/create-portfolio-item.dto';
import { UpdatePortfolioItemDto } from './dto/update-portfolio-item.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';
import type { DbPortfolioItem } from '../../common/interfaces/database.interfaces';
import type {
  InstagramUnavailableResult,
  InstagramTokenRefreshResult,
} from './social-sync.service';

/**
 * Admin alias controller: forwards /admin/portfolio/* to PortfolioService.
 * The frontend calls /admin/portfolio; the main PortfolioController lives at /portfolio.
 */
@ApiTags('Admin Portfolio')
@Controller('admin/portfolio')
@UseGuards(SupabaseAuthGuard, AdminGuard)
@UseInterceptors(NoCacheCacheControlInterceptor, AuditInterceptor)
export class AdminPortfolioController {
  constructor(
    private readonly portfolioService: PortfolioService,
    private readonly socialSyncService: SocialSyncService,
  ) {}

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

  @Post('instagram/refresh-token')
  @ApiOperation({
    summary: 'Refrescar el token de larga duración de Instagram',
  })
  @ApiResponse({ status: 200, description: 'Token refrescado' })
  async refreshInstagramToken(): Promise<
    InstagramTokenRefreshResult & { message: string }
  > {
    const result = await this.socialSyncService.refreshInstagramToken();
    return {
      ...result,
      message:
        `Token refrescado. Expira en ~${Math.round(result.expires_in / 86400)} días. ` +
        `Actualizá INSTAGRAM_ACCESS_TOKEN en las variables de entorno con el nuevo valor.`,
    };
  }

  @Post('sync/all')
  @ApiOperation({ summary: 'Sincronizar Instagram y TikTok en paralelo' })
  @ApiResponse({ status: 200, description: 'Ambas plataformas sincronizadas' })
  async syncAll(): Promise<{
    success: boolean;
    message: string;
    instagram: { count: number; success: boolean };
    tiktok: { count: number; success: boolean };
  }> {
    const [igResult, tkPosts] = await Promise.all([
      this.socialSyncService.syncInstagram(),
      this.socialSyncService.syncTikTok(),
    ]);

    let igCount = 0;
    let igSuccess = true;

    if ((igResult as InstagramUnavailableResult).unavailable) {
      igSuccess = false;
    } else {
      const igPosts = igResult as import('./social-sync.service').SyncedPost[];
      igCount = await this.portfolioService.saveSyncedItems(igPosts, true);
    }

    const tkCount = await this.portfolioService.saveSyncedItems(tkPosts, true);

    return {
      success: igSuccess || tkCount > 0,
      message: `Sync completado — Instagram: ${igCount} nuevos, TikTok: ${tkCount} nuevos.`,
      instagram: { count: igCount, success: igSuccess },
      tiktok: { count: tkCount, success: true },
    };
  }

  @Post('sync/:platform')
  @ApiOperation({ summary: 'Sincronizar posts de Instagram o TikTok' })
  @ApiResponse({ status: 200, description: 'Posts sincronizados' })
  async syncSocial(@Param('platform') platform: string): Promise<{
    success: boolean;
    message: string;
    count: number;
    code?: string;
  }> {
    let newItems: import('./social-sync.service').SyncedPost[] = [];
    if (platform === 'instagram') {
      const result = await this.socialSyncService.syncInstagram();
      if ((result as InstagramUnavailableResult).unavailable) {
        const unavailable = result as InstagramUnavailableResult;
        return {
          success: false,
          message: unavailable.message,
          count: 0,
          code: unavailable.code,
        };
      }
      newItems = result as import('./social-sync.service').SyncedPost[];
    } else if (platform === 'tiktok') {
      newItems = await this.socialSyncService.syncTikTok();
    } else {
      throw new Error('Platform not supported for sync');
    }

    const added = await this.portfolioService.saveSyncedItems(newItems, true);

    return {
      success: true,
      message: `Sincronización de ${platform} completada exitosamente.`,
      count: added,
    };
  }
}
