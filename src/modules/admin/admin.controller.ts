import { Controller, Get, Patch, Post, Body, Param, Query, UseGuards, UseInterceptors, UploadedFile, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { AdminService } from './admin.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { UpdateConfigDto } from './dto/update-config.dto';

interface CustomerHistoryResponse {
  customer: Record<string, unknown>;
  orders: Record<string, unknown>[];
  budgets: Record<string, unknown>[];
  stats: {
    totalSpent: number;
    pendingBudgets: number;
  };
}

/**
 * @controller AdminController
 * @description Panel de administración: gestión de clientes y vista 360°.
 */
@ApiTags('Admin')
@Controller('admin')
@UseGuards(SupabaseAuthGuard, AdminGuard)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  /**
   * Lista todos los perfiles de clientes.
   */
  @Get('customers')
  @ApiOperation({ summary: 'Listar clientes (paginado)' })
  @ApiResponse({ status: 200, description: 'Lista de clientes paginada' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async getAllCustomers(@Query() pagination: PaginationDto) {
    return this.adminService.getAllCustomersPaginated(pagination);
  }

  /**
   * Vista 360° de un cliente: perfil, pedidos, presupuestos y estadísticas.
   */
  @Get('customers/:id')
  @ApiOperation({ summary: 'Obtener historial completo de un cliente' })
  @ApiResponse({ status: 200, description: 'Vista 360° del cliente' })
  @ApiResponse({ status: 404, description: 'Cliente no encontrado' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async getCustomerHistory(
    @Param('id') id: string,
  ): Promise<CustomerHistoryResponse> {
    return this.adminService.getCustomerHistory(id);
  }

  /**
   * Actualiza una configuración del sitio (ej: background_image).
   */
  @Patch('config/:key')
  @ApiOperation({ summary: 'Actualizar configuración del sitio' })
  @ApiResponse({ status: 200, description: 'Configuración actualizada' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async updateConfig(
    @Param('key') key: string,
    @Body() dto: UpdateConfigDto,
  ): Promise<{ message: string }> {
    await this.adminService.updateSiteConfig(key, dto.value);
    return { message: `Configuración ${key} actualizada correctamente.` };
  }

  /**
   * Obtiene una configuración del sitio por su clave.
   */
  @Get('config/:key')
  @ApiOperation({ summary: 'Obtener configuración del sitio' })
  @ApiResponse({ status: 200, description: 'Valor de la configuración' })
  @ApiResponse({ status: 404, description: 'Configuración no encontrada' })
  async getConfig(@Param('key') key: string): Promise<{ value: string | null }> {
    const value = await this.adminService.getSiteConfig(key);
    return { value };
  }

  /**
   * Sube una imagen al storage (vía admin).
   */
  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Subir imagen al storage (Admin)' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Imagen subida con éxito' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async uploadFile(@UploadedFile() file: Express.Multer.File): Promise<{ url: string }> {
    if (!file) {
      throw new BadRequestException('No se ha proporcionado ninguna imagen');
    }
    const url = await this.adminService.uploadImage(file);
    return { url };
  }
}
