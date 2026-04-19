import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiConsumes } from '@nestjs/swagger';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { NoCacheCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { AuditInterceptor } from '../../common/interceptors/audit.interceptor';
import { ImageOptimizationInterceptor } from '../../common/interceptors/image-optimization.interceptor';
import { ImageBucket } from '../../common/decorators/image-bucket.decorator';
import { AdminService } from './admin.service';
import { UploadService } from '../upload/upload.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { PaginationDto, PaginatedResponse } from '../../common/dto/pagination.dto';
import {
  DbProfile,
  DbProduct,
  CustomerWithStatus,
} from '../../common/interfaces/database.interfaces';
import { SendCouponBulkDto } from './dto/send-coupon-bulk.dto';
import { BatchUpdateTagsDto } from './dto/batch-update-tags.dto';
import { UpdateConfigDto } from './dto/update-config.dto';
import { SanitizedOrder, SanitizedBudget } from '../../common/utils/sanitize-response';
import {
  validateUploadedFile,
  validateUploadedFiles,
} from '../../common/validators/file-upload.validator';

interface CustomerHistoryResponse {
  customer: DbProfile;
  orders: SanitizedOrder[];
  budgets: SanitizedBudget[];
  stats: {
    totalSpent: number;
    pendingBudgets: number;
  };
}

/**
 * @controller AdminController
 * @description Funciones exclusivas de administración: gestión de usuarios, config y media.
 */
@ApiTags('Admin')
@Controller('admin')
@UseGuards(SupabaseAuthGuard, AdminGuard)
@UseInterceptors(NoCacheCacheControlInterceptor, AuditInterceptor)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly uploadService: UploadService,
  ) {}

  @Get('dashboard/kpis')
  @ApiOperation({ summary: 'KPIs de revenue, pedidos y budgets (admin)' })
  @ApiResponse({
    status: 200,
    description: 'KPIs del mes actual vs mes anterior',
  })
  async getDashboardKpis(): Promise<{
    revenueThisMonth: number;
    revenueLastMonth: number;
    revenueGrowth: string | null;
    ordersThisMonth: number;
    ordersLastMonth: number;
    pendingBudgets: number;
    pendingOrders: number;
  }> {
    return this.adminService.getDashboardKpis();
  }

  @Get('customers')
  @ApiOperation({ summary: 'Listar todos los clientes (admin, paginado)' })
  @ApiResponse({ status: 200, description: 'Lista de clientes' })
  async getAllCustomers(
    @Query() pagination: PaginationDto,
  ): Promise<PaginatedResponse<CustomerWithStatus>> {
    return this.adminService.getAllCustomersPaginated(pagination);
  }

  @Post('customers/send-coupon')
  @ApiOperation({ summary: 'Enviar cupón a múltiples clientes' })
  @ApiResponse({ status: 200, description: 'Cupón enviado' })
  async sendCouponBulk(
    @Body() dto: SendCouponBulkDto,
  ): Promise<{ sent: number; failed: number; message: string }> {
    const result = await this.adminService.sendCouponBulk(dto);
    return {
      ...result,
      message: `Cupón enviado a ${result.sent} cliente${result.sent !== 1 ? 's' : ''} correctamente`,
    };
  }

  /**
   * Vista 360 del Cliente.
   */
  @Get('customers/:id/history')
  @ApiOperation({ summary: 'Obtener historial completo de un cliente' })
  @ApiResponse({ status: 200, description: 'Historial cargado' })
  async getCustomerHistory(@Param('id') id: string): Promise<CustomerHistoryResponse> {
    return this.adminService.getCustomerHistory(id);
  }

  @Delete('users/:id')
  @ApiOperation({ summary: 'Eliminar usuario de auth y su perfil (admin)' })
  @ApiResponse({ status: 200, description: 'Usuario eliminado' })
  async deleteUser(@Param('id') id: string): Promise<{ message: string }> {
    await this.adminService.deleteUser(id);
    return { message: 'Usuario eliminado correctamente' };
  }

  @Get('config/:key')
  @ApiOperation({ summary: 'Obtener valor de configuración global' })
  async getConfig(@Param('key') key: string): Promise<{ value: string | null }> {
    const value = await this.adminService.getSiteConfig(key);
    return { value };
  }

  @Post('config/:key')
  @ApiOperation({ summary: 'Actualizar configuración global' })
  async updateConfig(
    @Param('key') key: string,
    @Body() dto: UpdateConfigDto,
  ): Promise<{ success: boolean; message: string }> {
    await this.adminService.updateSiteConfig(key, dto.value);
    return { success: true, message: 'Configuración actualizada' };
  }

  @Get('tags')
  @ApiOperation({
    summary: 'Obtener todos los tags únicos de productos (admin)',
  })
  @ApiResponse({ status: 200, description: 'Lista de tags únicos' })
  async getAllTags(): Promise<string[]> {
    return this.adminService.getAllProductTags();
  }

  @Put('products/:id/tags')
  @ApiOperation({ summary: 'Reemplazar tags de un producto (admin)' })
  @ApiResponse({ status: 200, description: 'Producto actualizado' })
  async updateProductTags(
    @Param('id') id: string,
    @Body('tags') tags: string[],
  ): Promise<DbProduct & { message: string }> {
    const product = await this.adminService.updateProductTags(id, tags);
    return {
      ...product,
      message: 'Tags del producto actualizados correctamente',
    };
  }

  @Post('tags/batch')
  @ApiOperation({
    summary: 'Actualizar tags en múltiples productos (add|remove|replace)',
  })
  @ApiResponse({
    status: 200,
    description: 'Cantidad de productos actualizados',
  })
  async batchUpdateTags(@Body() dto: BatchUpdateTagsDto): Promise<{ updated: number }> {
    return this.adminService.batchUpdateTags(dto.productIds, dto.tags, dto.mode);
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'), ImageOptimizationInterceptor)
  @ImageBucket('product-images')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Subir imagen al bucket (máx 2MB, JPEG/PNG/WebP/AVIF)',
  })
  async uploadFile(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 10 * 1024 * 1024 }), // 10 MB (client compresses first)
          new FileTypeValidator({ fileType: /^image\/(jpeg|png|webp|avif)$/ }),
        ],
        errorHttpStatusCode: 422,
      }),
    )
    file: Express.Multer.File,
  ): Promise<{ url: string }> {
    // Defense-in-depth: validate extension + MIME against shared whitelist
    validateUploadedFile(file);
    const url = await this.adminService.uploadImage(file);
    return { url };
  }

  @Post('upload-multiple')
  @UseInterceptors(FilesInterceptor('files', 10))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Subir múltiples imágenes al bucket (máx 10 × 2MB, JPEG/PNG/WebP/AVIF)',
  })
  async uploadFiles(
    @UploadedFiles(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 10 * 1024 * 1024 }), // 10 MB (client compresses first)
          new FileTypeValidator({ fileType: /^image\/(jpeg|png|webp|avif)$/ }),
        ],
        errorHttpStatusCode: 422,
      }),
    )
    files: Express.Multer.File[],
  ): Promise<{ urls: string[] }> {
    // Defense-in-depth: validate extensions + MIMEs against shared whitelist
    validateUploadedFiles(files);
    const urls = await this.adminService.uploadImages(files);
    return { urls };
  }

  @Post('upload/events')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Subir imagen para evento (máx 10MB, JPEG/PNG/WebP/AVIF)',
  })
  async uploadEventFile(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 10 * 1024 * 1024 }),
          new FileTypeValidator({ fileType: /^image\/(jpeg|png|webp|avif)$/ }),
        ],
        errorHttpStatusCode: 422,
      }),
    )
    file: Express.Multer.File,
  ): Promise<{ url: string }> {
    // Defense-in-depth: validate extension + MIME against shared whitelist
    validateUploadedFile(file);
    const url = await this.adminService.uploadImage(file, 'events');
    return { url };
  }

  @Post('upload-budget')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Subir archivo de presupuesto al bucket (admin)' })
  @ApiResponse({ status: 201, description: 'URL pública del archivo subido' })
  async uploadBudgetFile(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 10 * 1024 * 1024 }),
          new FileTypeValidator({
            fileType: /^(image\/(jpeg|png|webp|gif)|application\/pdf)$/,
          }),
        ],
      }),
    )
    file: Express.Multer.File,
  ): Promise<{ url: string }> {
    // Defense-in-depth: validate extension + MIME against shared whitelist
    validateUploadedFile(file);
    const { url } = await this.uploadService.uploadBudgetFile(file);
    return { url };
  }
}
