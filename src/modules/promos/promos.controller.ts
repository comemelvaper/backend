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
import { NoCacheCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { PromosService } from './promos.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { CreatePromoDto, UpdatePromoDto } from './dto/promo.dto';
import { DbPromo } from '../../common/interfaces/database.interfaces';

@ApiTags('Promos')
@Controller('promos')
export class PromosController {
  constructor(private readonly promosService: PromosService) {}

  @Get()
  @ApiOperation({ summary: 'Obtener todas las promociones activas' })
  @ApiResponse({ status: 200, description: 'Promociones activas' })
  async getActivePromos(): Promise<DbPromo[]> {
    return this.promosService.getActivePromos();
  }

  @Get('all')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @UseInterceptors(NoCacheCacheControlInterceptor)
  @ApiOperation({ summary: 'Obtener todas las promociones (Admin)' })
  @ApiResponse({ status: 200, description: 'Todas las promociones' })
  async getAllPromos(): Promise<DbPromo[]> {
    return this.promosService.getAllPromos();
  }

  @Post()
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Crear una nueva promoción (Admin)' })
  @ApiResponse({ status: 201, description: 'Promoción creada' })
  async createPromo(
    @Body() dto: CreatePromoDto,
  ): Promise<DbPromo & { message: string }> {
    const promo = await this.promosService.createPromo(dto);
    return { ...promo, message: 'Promoción creada correctamente' };
  }

  @Patch(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Actualizar una promoción (Admin)' })
  @ApiResponse({ status: 200, description: 'Promoción actualizada' })
  async updatePromo(
    @Param('id') id: string,
    @Body() dto: UpdatePromoDto,
  ): Promise<DbPromo & { message: string }> {
    const promo = await this.promosService.updatePromo(id, dto);
    return { ...promo, message: 'Promoción actualizada' };
  }

  @Delete(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Eliminar una promoción (Admin)' })
  @ApiResponse({ status: 200, description: 'Promoción eliminada' })
  async deletePromo(@Param('id') id: string): Promise<{ message: string }> {
    await this.promosService.deletePromo(id);
    return { message: 'Promoción eliminada' };
  }
}
