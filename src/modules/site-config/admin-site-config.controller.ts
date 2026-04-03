import {
  Controller,
  Get,
  Put,
  Delete,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  UseGuards,
  Logger,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody } from '@nestjs/swagger';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { SiteConfigService } from './site-config.service';
import { DbSiteConfig } from '../../common/interfaces/database.interfaces';

@ApiTags('Admin / SiteConfig')
@Controller('admin/site-config')
@UseGuards(SupabaseAuthGuard, AdminGuard)
export class AdminSiteConfigController {
  private readonly logger = new Logger(AdminSiteConfigController.name);

  constructor(private readonly siteConfigService: SiteConfigService) {}

  @Get()
  @ApiOperation({ summary: 'Listar todas las configuraciones del sitio (admin)' })
  @ApiResponse({ status: 200, description: 'Lista completa de configuraciones' })
  async getAll(): Promise<DbSiteConfig[]> {
    return this.siteConfigService.getAllConfig();
  }

  @Put(':key')
  @ApiOperation({ summary: 'Crear o actualizar una configuración del sitio (admin)' })
  @ApiBody({ schema: { type: 'object', properties: { value: { type: 'string' } }, required: ['value'] } })
  @ApiResponse({ status: 200, description: 'Configuración actualizada' })
  async upsert(
    @Param('key') key: string,
    @Body('value') value: string,
  ): Promise<DbSiteConfig> {
    this.logger.log(`Admin upsert site-config: key=${key}`);
    return this.siteConfigService.setConfig(key, value);
  }

  @Delete(':key')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar una configuración del sitio (admin)' })
  @ApiResponse({ status: 204, description: 'Configuración eliminada' })
  async remove(@Param('key') key: string): Promise<void> {
    this.logger.log(`Admin delete site-config: key=${key}`);
    return this.siteConfigService.deleteConfig(key);
  }
}
