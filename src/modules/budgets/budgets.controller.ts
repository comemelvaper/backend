import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  ParseUUIDPipe,
  Body,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  UploadedFiles,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiResponse, ApiConsumes } from '@nestjs/swagger';
import { BudgetsService } from './budgets.service';
import { BudgetEmailLogEntry } from './repositories/budget-email-log.repository';
import { RequestBudgetDto } from './dto/request-budget.dto';
import { RequestGuestBudgetDto } from './dto/request-guest-budget.dto';
import { UpdateBudgetDto } from './dto/update-budget.dto';
import { CreateAdminProposalDto } from './dto/create-admin-proposal.dto';
import { AdminUploadPdfDto } from './dto/admin-upload-pdf.dto';
import { SendFinalPdfDto } from './dto/send-final-pdf.dto';
import { RequestRevisionDto } from './dto/request-revision.dto';
import { BudgetTransitionDto } from './dto/budget-transition.dto';
import { BudgetRespondDto } from './dto/budget-respond.dto';
import type { BudgetStatus } from './services/budget-state.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { PaginatedResponse } from '../../common/dto/pagination.dto';
import { BudgetFilterDto } from './dto/budget-filter.dto';
import {
  validateUploadedFile,
  validateUploadedFiles,
} from '../../common/validators/file-upload.validator';

/**
 * @controller BudgetsController
 * @description Gestión de presupuestos de diseño: listado y finalización con PDF.
 */
@ApiTags('Budgets')
@Controller('budgets')
export class BudgetsController {
  constructor(
    private readonly budgetsService: BudgetsService,
    private readonly configService: ConfigService,
  ) {}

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
    @Query() filter: BudgetFilterDto,
  ): Promise<PaginatedResponse<Record<string, unknown>>> {
    return this.budgetsService.findAllPaginated(filter);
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
   * Eliminar un presupuesto (Admin).
   */
  @Delete(':id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Eliminar presupuesto (Admin)' })
  @ApiResponse({ status: 200, description: 'Presupuesto eliminado' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async deleteBudget(@Param('id') id: string): Promise<{ deleted: boolean }> {
    await this.budgetsService.deleteBudget(id);
    return { deleted: true };
  }

  /**
   * Admin uploads a manually-generated PDF for a budget, marks it prepared and notifies client.
   */
  @Post(':id/admin-upload-pdf')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Subir PDF de presupuesto preparado por el admin (admin)',
  })
  @ApiResponse({ status: 200, description: 'PDF subido y cliente notificado' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async adminUploadPdf(
    @Param('id') id: string,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 10 * 1024 * 1024 }),
          new FileTypeValidator({ fileType: 'application/pdf' }),
        ],
      }),
    )
    file: Express.Multer.File,
    @Body() dto: AdminUploadPdfDto,
  ): Promise<{
    id: string;
    status: string;
    admin_pdf_url: string;
    signed_url: string;
  }> {
    // Defense-in-depth: validate extension + MIME against shared whitelist
    validateUploadedFile(file);
    return this.budgetsService.adminUploadPdf(id, file, dto);
  }

  /**
   * Genera el PDF del presupuesto en el backend (Puppeteer), lo sube al bucket
   * privado y envía el email adjunto al cliente. Reemplaza el flow del front
   * con html2canvas-pro + FormData (que rompía en prod por oklch de Tailwind 4).
   */
  @Post(':id/send-final-pdf')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({
    summary: 'Generar PDF de presupuesto en backend + enviar email al cliente (admin)',
  })
  @ApiResponse({ status: 201, description: 'PDF generado y email enviado' })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  @ApiResponse({ status: 404, description: 'Presupuesto no encontrado' })
  async sendFinalPdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendFinalPdfDto,
  ): Promise<{ id: string; admin_pdf_url: string; signed_url: string }> {
    return this.budgetsService.sendFinalPdf(id, dto);
  }

  /**
   * Cliente autenticado solicita una revisión de su presupuesto preparado.
   */
  @Post(':id/request-revision')
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Solicitar revisión de un presupuesto (cliente)' })
  @ApiResponse({ status: 200, description: 'Revisión solicitada' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async requestRevision(
    @Param('id') id: string,
    @Body() dto: RequestRevisionDto,
    @Req() req: Request & { user: { id: string } },
  ): Promise<{ id: string; status: string }> {
    return this.budgetsService.requestRevision(id, req.user.id, dto.reason);
  }

  @Post('admin-create')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({
    summary: 'Iniciar presupuesto para un usuario por email (admin)',
  })
  @ApiResponse({ status: 201, description: 'Presupuesto iniciado' })
  async createAdminProposal(@Body() dto: CreateAdminProposalDto): Promise<Record<string, unknown>> {
    return this.budgetsService.createAdminProposal(
      dto.email,
      dto.title,
      dto.description,
      dto.phone,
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
  async getAdminPdf(@Param('id') id: string, @Res() res: Response): Promise<void> {
    const url = await this.budgetsService.getAdminPdfSignedUrl(id);
    res.redirect(302, url);
  }

  /**
   * Devuelve el histórico de emails (`budget_email_log`) enviados al cliente para este presupuesto.
   * GET /budgets/:id/email-history
   */
  @Get(':id/email-history')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Obtener histórico de emails enviados del presupuesto (admin)' })
  @ApiResponse({ status: 200, description: 'Histórico de emails' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async getEmailHistory(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ emails: BudgetEmailLogEntry[] }> {
    const emails = await this.budgetsService.getEmailHistory(id);
    return { emails };
  }

  /**
   * Transición administrativa de estado del presupuesto.
   * Valida currentStatus → to contra ADMIN_TRANSITIONS y dispara emails + audit.
   * POST /budgets/:id/transition
   */
  @Post(':id/transition')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Transicionar estado del presupuesto (admin)' })
  @ApiResponse({ status: 200, description: 'Estado transicionado' })
  @ApiResponse({ status: 400, description: 'Transición inválida' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  @ApiResponse({ status: 404, description: 'Presupuesto no encontrado' })
  async transitionBudget(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BudgetTransitionDto,
  ): Promise<{ id: string; status: BudgetStatus; respondUrl?: string }> {
    return this.budgetsService.transitionAdmin(id, dto.to, dto.metadata);
  }

  /**
   * Cliente responde al presupuesto via token firmado persistido en DB.
   * Solo se puede transitar desde `prepared` a `accepted` o `rejected`.
   * POST /budgets/respond (público)
   */
  @Post('respond')
  @Throttle({ short: { ttl: 60000, limit: 10 } })
  @ApiOperation({ summary: 'Aceptar o rechazar presupuesto por token (público)' })
  @ApiResponse({ status: 200, description: 'Respuesta registrada' })
  @ApiResponse({ status: 400, description: 'Token inválido o estado incorrecto' })
  async respondWithToken(
    @Body() dto: BudgetRespondDto,
  ): Promise<{ success: true; status: 'accepted' | 'rejected' }> {
    return this.budgetsService.respondWithToken(dto.token, dto.action);
  }

  /**
   * Valida el token de respuesta y devuelve un resumen del presupuesto
   * para que el frontend muestre los detalles antes de accept/reject.
   * GET /budgets/respond/validate?token=XXX (público)
   */
  @Get('respond/validate')
  @Throttle({ short: { ttl: 60000, limit: 20 } })
  @ApiOperation({ summary: 'Validar token de respuesta de presupuesto (público)' })
  @ApiResponse({ status: 200, description: 'Resultado de validación del token' })
  async validateResponseToken(@Query('token') token: string): Promise<
    | {
        valid: true;
        budget: {
          id: string;
          clientName: string;
          title: string;
          finalPrice: number | null;
          status: BudgetStatus;
          pdfUrl: string | null;
        };
      }
    | { valid: false; reason: 'expired' | 'used' | 'invalid' }
  > {
    if (!token || typeof token !== 'string') {
      return { valid: false, reason: 'invalid' };
    }
    return this.budgetsService.validateResponseToken(token);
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
      this.configService.get<string>('FRONTEND_URL') ?? 'https://martasubliarte.com';
    try {
      const checkoutUrl = await this.budgetsService.respondToBudget(id, action, token);
      if (checkoutUrl) {
        // Accepted + has price → redirect to Stripe hosted checkout
        res.redirect(checkoutUrl);
      } else {
        const message = action === 'accept' ? 'presupuesto-aceptado' : 'presupuesto-rechazado';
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
    // Defense-in-depth: validate extensions + MIMEs against shared whitelist
    validateUploadedFiles(files);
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
  async requestGuestBudget(@Body() dto: RequestGuestBudgetDto): Promise<Record<string, unknown>> {
    return this.budgetsService.createGuestProposal(dto);
  }
}
