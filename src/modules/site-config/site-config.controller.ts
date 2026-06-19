import { Controller, Get, Param, Query, UseInterceptors } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery } from '@nestjs/swagger';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SiteConfigService } from './site-config.service';
import { ShortCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { DbSiteConfig } from '../../common/interfaces/database.interfaces';

@ApiTags('SiteConfig')
@Controller('site-config')
@UseInterceptors(ShortCacheControlInterceptor)
export class SiteConfigController {
  constructor(
    @InjectPinoLogger(SiteConfigController.name)
    private readonly logger: PinoLogger,
    private readonly siteConfigService: SiteConfigService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Obtener todas las configuraciones' })
  @ApiResponse({ status: 200, description: 'Lista de configuraciones' })
  async getAll(): Promise<DbSiteConfig[]> {
    try {
      return await this.siteConfigService.getAllConfig();
    } catch (err: unknown) {
      this.logger.warn(`getAll failed — returning empty array: ${(err as Error).message}`);
      return [];
    }
  }

  @Get('batch')
  @ApiOperation({
    summary: 'Obtener múltiples configuraciones en una sola llamada',
  })
  @ApiQuery({
    name: 'keys',
    description: 'Claves separadas por coma',
    example: 'theme_text,theme_accent,background_image',
  })
  @ApiResponse({ status: 200, description: 'Mapa de clave → valor' })
  async getBatch(@Query('keys') keys: string): Promise<Record<string, string | null>> {
    const keyList = (keys ?? '')
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    try {
      return await this.siteConfigService.getConfigBatch(keyList);
    } catch (err: unknown) {
      this.logger.warn(`getBatch(${keys}) failed — returning nulls: ${(err as Error).message}`);
      return Object.fromEntries(keyList.map((k) => [k, null]));
    }
  }

  @Get(':key')
  @ApiOperation({ summary: 'Obtener una configuración por clave' })
  @ApiResponse({ status: 200, description: 'Valor de la configuración' })
  async getOne(@Param('key') key: string): Promise<{ value: string | null }> {
    try {
      const value = await this.siteConfigService.getConfig(key);
      return { value };
    } catch (err: unknown) {
      this.logger.warn(`getOne(${key}) failed — returning null: ${(err as Error).message}`);
      return { value: null };
    }
  }
}
