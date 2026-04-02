import { Controller, Get, Param, Logger } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { SiteConfigService } from './site-config.service';
import { DbSiteConfig } from '../../common/interfaces/database.interfaces';

@ApiTags('SiteConfig')
@Controller('site-config')
export class SiteConfigController {
  private readonly logger = new Logger(SiteConfigController.name);

  constructor(private readonly siteConfigService: SiteConfigService) {}

  @Get()
  @ApiOperation({ summary: 'Obtener todas las configuraciones' })
  @ApiResponse({ status: 200, description: 'Lista de configuraciones' })
  async getAll(): Promise<DbSiteConfig[]> {
    try {
      return await this.siteConfigService.getAllConfig();
    } catch (err: unknown) {
      this.logger.warn(
        `getAll failed — returning empty array: ${(err as Error).message}`,
      );
      return [];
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
      this.logger.warn(
        `getOne(${key}) failed — returning null: ${(err as Error).message}`,
      );
      return { value: null };
    }
  }
}
