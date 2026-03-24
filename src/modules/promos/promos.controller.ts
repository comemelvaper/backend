import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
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
  @ApiOperation({ summary: 'Obtener todas las promociones (Admin)' })
  @ApiResponse({ status: 200, description: 'Todas las promociones' })
  async getAllPromos(): Promise<DbPromo[]> {
    return this.promosService.getAllPromos();
  }

  @Post()
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Crear una nueva promoción (Admin)' })
  @ApiResponse({ status: 201, description: 'Promoción creada' })
  async createPromo(@Body() dto: CreatePromoDto): Promise<DbPromo> {
    return this.promosService.createPromo(dto);
  }

  @Patch(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Actualizar una promoción (Admin)' })
  @ApiResponse({ status: 200, description: 'Promoción actualizada' })
  async updatePromo(
    @Param('id') id: string,
    @Body() dto: UpdatePromoDto,
  ): Promise<DbPromo> {
    return this.promosService.updatePromo(id, dto);
  }

  @Delete(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Eliminar una promoción (Admin)' })
  @ApiResponse({ status: 200, description: 'Promoción eliminada' })
  async deletePromo(@Param('id') id: string): Promise<void> {
    return this.promosService.deletePromo(id);
  }
}
