import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiConsumes,
} from '@nestjs/swagger';
import { BudgetsService } from './budgets.service';
import { RequestBudgetDto } from './dto/request-budget.dto';
import { RequestGuestBudgetDto } from './dto/request-guest-budget.dto';
import { FinalizeBudgetDto } from './dto/finalize-budget.dto';
import { UpdateBudgetDto } from './dto/update-budget.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';

interface BudgetFinalizeResponse {
  message: string;
  url: string;
}

/**
 * @controller BudgetsController
 * @description Gestión de presupuestos de diseño: listado y finalización con PDF.
 */
@ApiTags('Budgets')
@Controller('budgets')
export class BudgetsController {
  constructor(private readonly budgetsService: BudgetsService) {}

  /**
   * Solicitar un presupuesto (usuario autenticado, NO admin).
   */
  @Post('request')
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Solicitar un presupuesto' })
  @ApiResponse({ status: 201, description: 'Presupuesto solicitado' })
  async requestBudget(
    @Body() dto: RequestBudgetDto,
    @Req() req: Request & { user: { id: string } },
  ): Promise<Record<string, unknown>> {
    return this.budgetsService.createProposal(
      req.user.id,
      dto.title,
      dto.description,
      dto.productId,
      dto.designFileUrl,
      dto.designPreferences,
      dto.phone,
      dto.imagesUrls,
      dto.designPreference,
    );
  }

  /**
   * Lista todos los presupuestos con información del usuario (admin).
   */
  @Get()
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Listar todos los presupuestos (admin, paginado)' })
  @ApiResponse({ status: 200, description: 'Lista de presupuestos paginada' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async findAll(
    @Query() pagination: PaginationDto,
  ): Promise<PaginatedResponse<Record<string, unknown>>> {
    return this.budgetsService.findAllPaginated(pagination);
  }

  /**
   * Finaliza un presupuesto: genera PDF, actualiza estado y notifica al cliente.
   */
  @Post(':id/finalize')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Finalizar presupuesto (admin)' })
  @ApiResponse({ status: 200, description: 'Presupuesto finalizado' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async finalizeBudget(
    @Param('id') id: string,
    @Body() dto: FinalizeBudgetDto & { budgetUrl?: string },
  ): Promise<BudgetFinalizeResponse> {
    return this.budgetsService.finalizeBudget(id, dto);
  }

  /**
   * Actualiza un presupuesto (Admin): permite "llenar" el presupuesto con detalles técnicos y precio.
   */
  @Patch(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Actualizar/Llenar presupuesto (Admin)' })
  @ApiResponse({ status: 200, description: 'Presupuesto actualizado' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async updateBudget(
    @Param('id') id: string,
    @Body() dto: UpdateBudgetDto,
  ): Promise<Record<string, unknown>> {
    return this.budgetsService.updateBudgetAdmin(id, dto);
  }

  @Post('admin-create')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({
    summary: 'Iniciar presupuesto para un usuario por email (admin)',
  })
  @ApiResponse({ status: 201, description: 'Presupuesto iniciado' })
  async createAdminProposal(
    @Body() dto: { email: string; title: string; description: string },
  ): Promise<Record<string, unknown>> {
    return this.budgetsService.createAdminProposal(
      dto.email,
      dto.title,
      dto.description,
    );
  }

  @Patch(':id/status')
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Aceptar o rechazar un presupuesto' })
  @ApiResponse({ status: 200, description: 'Estado actualizado' })
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: 'accepted' | 'rejected',
    @Req() req: Request & { user: { id: string } },
  ): Promise<Record<string, unknown>> {
    return this.budgetsService.updateBudgetStatus(id, req.user.id, status);
  }

  /**
   * Upload images for a quote request (no auth required — guests can use this).
   */
  @Post('upload-images')
  @UseInterceptors(FilesInterceptor('files', 10))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Subir imágenes de referencia para un presupuesto (sin auth)',
  })
  @ApiResponse({
    status: 201,
    description: 'Imágenes subidas, devuelve URLs públicas',
  })
  async uploadImages(
    @UploadedFiles() files: Express.Multer.File[],
  ): Promise<{ urls: string[] }> {
    const urls = await this.budgetsService.uploadQuoteImages(files);
    return { urls };
  }

  /**
   * Solicitar un presupuesto como invitado (sin autenticación).
   */
  @Post('request-guest')
  @ApiOperation({
    summary: 'Solicitar un presupuesto como invitado (sin auth)',
  })
  @ApiResponse({
    status: 201,
    description: 'Presupuesto de invitado solicitado',
  })
  async requestGuestBudget(
    @Body() dto: RequestGuestBudgetDto,
  ): Promise<Record<string, unknown>> {
    return this.budgetsService.createGuestProposal(dto);
  }
}
