import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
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
import { CreateAdminProposalDto } from './dto/create-admin-proposal.dto';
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
  @Throttle({ short: { ttl: 60000, limit: 5 } })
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
      dto.eventDate,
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

  /**
   * Admin responds to a budget request with itemized pricing, generates PDF, notifies client.
   */
  @Post('admin-response/:proposalId')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Responder presupuesto con detalles y PDF (admin)' })
  @ApiResponse({ status: 200, description: 'Presupuesto enviado al cliente' })
  async adminRespondToBudget(
    @Param('proposalId') proposalId: string,
    @Body()
    body: {
      items: { name: string; quantity: number; unitPrice: number }[];
      notes?: string;
      totalPrice: number;
      discount?: number;
    },
  ): Promise<{ message: string; pdfUrl: string }> {
    return this.budgetsService.adminRespondToBudget(proposalId, body);
  }

  @Post('admin-create')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({
    summary: 'Iniciar presupuesto para un usuario por email (admin)',
  })
  @ApiResponse({ status: 201, description: 'Presupuesto iniciado' })
  async createAdminProposal(
    @Body() dto: CreateAdminProposalDto,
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
   * Devuelve una signed URL de larga duración (10 años) para el PDF del presupuesto.
   * Redirige con 302 a la URL firmada — el token siempre es fresco.
   * GET /budgets/:id/pdf
   */
  @Get(':id/pdf')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({
    summary: 'Obtener PDF de presupuesto con redirect a signed URL (admin)',
  })
  @ApiResponse({ status: 302, description: 'Redirige a la signed URL del PDF' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  @ApiResponse({ status: 404, description: 'Presupuesto o PDF no encontrado' })
  async getAdminPdf(
    @Param('id') id: string,
    @Res() res: Response,
  ): Promise<void> {
    const url = await this.budgetsService.getAdminPdfSignedUrl(id);
    res.redirect(302, url);
  }

  /**
   * Respuesta del cliente al presupuesto mediante enlace firmado (HMAC).
   * GET /budgets/:id/respond?action=accept|reject&token=<hmac>
   */
  @Get(':id/respond')
  @ApiOperation({
    summary: 'Aceptar o rechazar presupuesto via enlace firmado',
  })
  @ApiResponse({
    status: 302,
    description: 'Redirige al frontend con el resultado',
  })
  async respondToBudget(
    @Param('id') id: string,
    @Query('action') action: string,
    @Query('token') token: string,
    @Res() res: Response,
  ): Promise<void> {
    const frontendUrl =
      process.env['FRONTEND_URL'] ?? 'https://martasubliarte.com';
    try {
      const checkoutUrl = await this.budgetsService.respondToBudget(
        id,
        action,
        token,
      );
      if (checkoutUrl) {
        // Accepted + has price → redirect to Stripe hosted checkout
        res.redirect(checkoutUrl);
      } else {
        const message =
          action === 'accept'
            ? 'presupuesto-aceptado'
            : 'presupuesto-rechazado';
        res.redirect(`${frontendUrl}/presupuesto-confirmado?status=${message}`);
      }
    } catch {
      res.redirect(`${frontendUrl}/presupuesto-confirmado?status=error`);
    }
  }

  /**
   * Upload images for a quote request (no auth required — guests can use this).
   */
  @Post('upload-images')
  @Throttle({ short: { ttl: 900000, limit: 5 } })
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
    @UploadedFiles(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 5 * 1024 * 1024 }),
          new FileTypeValidator({ fileType: /^image\/(jpeg|png|webp|gif)$/ }),
        ],
      }),
    )
    files: Express.Multer.File[],
  ): Promise<{ urls: string[] }> {
    const urls = await this.budgetsService.uploadQuoteImages(files);
    return { urls };
  }

  /**
   * Solicitar un presupuesto como invitado (sin autenticación).
   */
  @Post('request-guest')
  @Throttle({ short: { ttl: 900000, limit: 5 } })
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
