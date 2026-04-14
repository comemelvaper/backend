import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { NoCacheCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { AuditInterceptor } from '../../common/interceptors/audit.interceptor';
import { AdminNoteResponse, AdminNotesService } from './admin-notes.service';
import { CreateAdminNoteDto } from './dto/create-admin-note.dto';
import { UpdateAdminNoteDto } from './dto/update-admin-note.dto';
import { AdminGuard, SupabaseAuthGuard } from '../auth/guards/auth.guard';

/**
 * @controller AdminNotesController
 * @description CRUD de notas rich-text del admin (Tiptap HTML).
 */
@ApiTags('AdminNotes')
@Controller('admin-notes')
@UseGuards(SupabaseAuthGuard, AdminGuard)
@UseInterceptors(NoCacheCacheControlInterceptor, AuditInterceptor)
export class AdminNotesController {
  constructor(private readonly adminNotesService: AdminNotesService) {}

  @Get()
  @ApiOperation({ summary: 'Listar notas del admin' })
  @ApiResponse({ status: 200, description: 'Lista de notas' })
  async findAll(): Promise<AdminNoteResponse[]> {
    return this.adminNotesService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener una nota por id' })
  @ApiResponse({ status: 200, description: 'Nota' })
  async findOne(@Param('id') id: string): Promise<AdminNoteResponse> {
    return this.adminNotesService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Crear nota' })
  @ApiResponse({ status: 201, description: 'Nota creada' })
  async create(@Body() dto: CreateAdminNoteDto): Promise<AdminNoteResponse> {
    return this.adminNotesService.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar nota' })
  @ApiResponse({ status: 200, description: 'Nota actualizada' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateAdminNoteDto,
  ): Promise<AdminNoteResponse> {
    return this.adminNotesService.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar nota' })
  @ApiResponse({ status: 200, description: 'Nota eliminada' })
  async remove(@Param('id') id: string): Promise<{ message: string }> {
    await this.adminNotesService.remove(id);
    return { message: 'Nota eliminada' };
  }
}
