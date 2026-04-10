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
import { SpecialEventsService } from './special-events.service';
import { CreateSpecialEventDto } from './dto/create-special-event.dto';
import { UpdateSpecialEventDto } from './dto/update-special-event.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import type { DbSpecialEvent } from '../../common/interfaces/database.interfaces';

@ApiTags('Special Events')
@Controller('special-events')
export class SpecialEventsController {
  constructor(private readonly specialEventsService: SpecialEventsService) {}

  /**
   * Public endpoint — no auth required.
   * Returns only active events.
   */
  @Get()
  @ApiOperation({ summary: 'Listar eventos especiales activos (público)' })
  @ApiResponse({ status: 200, description: 'Lista de eventos activos' })
  async findAllActive(): Promise<DbSpecialEvent[]> {
    return this.specialEventsService.getAllActive();
  }

  /**
   * Admin endpoint — all events including inactive.
   */
  @Get('admin')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @UseInterceptors(NoCacheCacheControlInterceptor)
  @ApiOperation({ summary: 'Listar todos los eventos (admin)' })
  @ApiResponse({ status: 200, description: 'Lista completa de eventos' })
  async findAll(): Promise<DbSpecialEvent[]> {
    return this.specialEventsService.getAll();
  }

  @Post()
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Crear evento especial (admin)' })
  @ApiResponse({ status: 201, description: 'Evento creado' })
  async create(
    @Body() dto: CreateSpecialEventDto,
  ): Promise<DbSpecialEvent & { message: string }> {
    const event = await this.specialEventsService.create(dto);
    return { ...event, message: 'Evento creado correctamente' };
  }

  @Patch(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Actualizar evento especial (admin)' })
  @ApiResponse({ status: 200, description: 'Evento actualizado' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateSpecialEventDto,
  ): Promise<DbSpecialEvent & { message: string }> {
    const event = await this.specialEventsService.update(id, dto);
    return { ...event, message: 'Evento actualizado' };
  }

  @Delete(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Eliminar evento especial (admin)' })
  @ApiResponse({ status: 200, description: 'Evento eliminado' })
  async remove(@Param('id') id: string): Promise<{ message: string }> {
    await this.specialEventsService.delete(id);
    return { message: 'Evento eliminado' };
  }
}
