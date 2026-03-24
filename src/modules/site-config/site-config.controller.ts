import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { SiteConfigService } from './site-config.service';
import { DbSiteConfig } from '../../common/interfaces/database.interfaces';

@ApiTags('SiteConfig')
@Controller('site-config')
export class SiteConfigController {
  constructor(private readonly siteConfigService: SiteConfigService) {}

  @Get()
  @ApiOperation({ summary: 'Obtener todas las configuraciones' })
  @ApiResponse({ status: 200, description: 'Lista de configuraciones' })
  async getAll(): Promise<DbSiteConfig[]> {
    return this.siteConfigService.getAllConfig();
  }

  @Get(':key')
  @ApiOperation({ summary: 'Obtener una configuración por clave' })
  @ApiResponse({ status: 200, description: 'Valor de la configuración' })
  async getOne(@Param('key') key: string): Promise<{ value: string | null }> {
    const value = await this.siteConfigService.getConfig(key);
    return { value };
  }
}
