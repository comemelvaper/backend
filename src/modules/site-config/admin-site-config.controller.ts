import {
  Controller,
  Get,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody } from '@nestjs/swagger';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { NoCacheCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { AuditInterceptor } from '../../common/interceptors/audit.interceptor';
import { SiteConfigService } from './site-config.service';
import { DbSiteConfig } from '../../common/interfaces/database.interfaces';

@ApiTags('Admin / SiteConfig')
@Controller('admin/site-config')
@UseGuards(SupabaseAuthGuard, AdminGuard)
@UseInterceptors(NoCacheCacheControlInterceptor, AuditInterceptor)
export class AdminSiteConfigController {
  constructor(
    @InjectPinoLogger(AdminSiteConfigController.name)
    private readonly logger: PinoLogger,
    private readonly siteConfigService: SiteConfigService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Listar todas las configuraciones del sitio (admin)',
  })
  @ApiResponse({
    status: 200,
    description: 'Lista completa de configuraciones',
  })
  async getAll(): Promise<Record<string, string>> {
    const configs = await this.siteConfigService.getAllConfig();
    return Object.fromEntries(configs.map((c) => [c.key, c.value]));
  }

  @Put('batch')
  @ApiOperation({
    summary: 'Guardar múltiples configuraciones en una sola petición (admin)',
  })
  @ApiBody({
    schema: { type: 'object', additionalProperties: { type: 'string' } },
  })
  @ApiResponse({ status: 200, description: 'Configuraciones guardadas' })
  async upsertBatch(
    @Body() entries: Record<string, string>,
  ): Promise<{ saved: number; message: string }> {
    const saved = await this.siteConfigService.setConfigBatch(entries);
    return {
      saved,
      message: `${saved} configuración${saved !== 1 ? 'es' : ''} guardada${saved !== 1 ? 's' : ''} correctamente`,
    };
  }

  @Put(':key')
  @ApiOperation({
    summary: 'Crear o actualizar una configuración del sitio (admin)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: { value: { type: 'string' } },
      required: ['value'],
    },
  })
  @ApiResponse({ status: 200, description: 'Configuración actualizada' })
  async upsert(
    @Param('key') key: string,
    @Body('value') value: string,
  ): Promise<DbSiteConfig & { message: string }> {
    this.logger.info(`Admin upsert site-config: key=${key}`);
    const config = await this.siteConfigService.setConfig(key, value);
    return { ...config, message: 'Configuración guardada correctamente' };
  }

  @Delete(':key')
  @ApiOperation({ summary: 'Eliminar una configuración del sitio (admin)' })
  @ApiResponse({ status: 200, description: 'Configuración eliminada' })
  async remove(@Param('key') key: string): Promise<{ message: string }> {
    this.logger.info(`Admin delete site-config: key=${key}`);
    await this.siteConfigService.deleteConfig(key);
    return { message: 'Configuración eliminada' };
  }
}
