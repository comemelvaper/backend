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
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { WorkTrackerService } from './work-tracker.service';
import type { WorkEntry, WorkEntryItem } from './work-tracker.service';
import type { PaginatedResponse } from '../../common/dto/pagination.dto';
import {
  CreateWorkEntryDto,
  WorkEntryItemDto,
} from './dto/create-work-entry.dto';
import {
  UpdateWorkEntryDto,
  UpdateWorkEntryItemDto,
} from './dto/update-work-entry.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';

@ApiTags('Work Tracker')
@Controller('work-tracker')
@UseGuards(SupabaseAuthGuard, AdminGuard)
export class WorkTrackerController {
  constructor(private readonly workTrackerService: WorkTrackerService) {}

  @Get()
  @ApiOperation({ summary: 'Listar registros de trabajo' })
  findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('showCompleted') showCompleted?: string,
  ): Promise<PaginatedResponse<WorkEntry>> {
    return this.workTrackerService.findAll(
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20,
      search || undefined,
      showCompleted !== undefined ? showCompleted === 'true' : undefined,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener un registro de trabajo' })
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<WorkEntry> {
    return this.workTrackerService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Crear registro de trabajo' })
  async create(
    @Body() dto: CreateWorkEntryDto,
  ): Promise<WorkEntry & { message: string }> {
    const entry = await this.workTrackerService.create(dto);
    return { ...entry, message: 'Registro de trabajo creado correctamente' };
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar registro de trabajo' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWorkEntryDto,
  ): Promise<WorkEntry & { message: string }> {
    const entry = await this.workTrackerService.update(id, dto);
    return { ...entry, message: 'Registro actualizado correctamente' };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar registro de trabajo' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ message: string }> {
    await this.workTrackerService.remove(id);
    return { message: 'Registro de trabajo eliminado' };
  }

  @Post(':id/items')
  @ApiOperation({ summary: 'Agregar producto a registro' })
  async addItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() item: WorkEntryItemDto,
  ): Promise<WorkEntryItem & { message: string }> {
    const result = await this.workTrackerService.addItem(id, item);
    return { ...result, message: 'Producto añadido al registro' };
  }

  @Patch('items/:itemId')
  @ApiOperation({ summary: 'Actualizar item de registro' })
  async updateItem(
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateWorkEntryItemDto,
  ): Promise<WorkEntryItem & { message: string }> {
    const result = await this.workTrackerService.updateItem(itemId, dto);
    return { ...result, message: 'Item actualizado correctamente' };
  }

  @Delete('items/:itemId')
  @ApiOperation({ summary: 'Eliminar item de registro' })
  async removeItem(
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ): Promise<{ message: string }> {
    await this.workTrackerService.removeItem(itemId);
    return { message: 'Item eliminado del registro' };
  }
}
