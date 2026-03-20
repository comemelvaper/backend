import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  ParseFilePipe,
  FileTypeValidator,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiConsumes,
} from '@nestjs/swagger';
import { BudgetsService } from './budgets.service';
import { RequestBudgetDto } from './dto/request-budget.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { PaginationDto } from '../../common/dto/pagination.dto';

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
  ) {
    return this.budgetsService.createProposal(req.user.id, dto.title, dto.description, dto.productId);
  }

  /**
   * Lista todos los presupuestos con información del usuario (admin).
   */
  @Get()
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Listar todos los presupuestos (admin, paginado)' })
  @ApiResponse({ status: 200, description: 'Lista de presupuestos paginada' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async findAll(@Query() pagination: PaginationDto) {
    return this.budgetsService.findAllPaginated(pagination);
  }

  /**
   * Finaliza un presupuesto: sube PDF, actualiza estado y notifica al cliente.
   */
  @Post(':id/finalize')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Finalizar presupuesto con PDF (admin)' })
  @ApiConsumes('multipart/form-data')
  @ApiResponse({ status: 200, description: 'Presupuesto finalizado' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  @UseInterceptors(FileInterceptor('file'))
  async finalizeBudget(
    @Param('id') id: string,
    @UploadedFile(
      new ParseFilePipe({
        validators: [new FileTypeValidator({ fileType: 'application/pdf' })],
      }),
    )
    file: Express.Multer.File,
  ): Promise<BudgetFinalizeResponse> {
    return this.budgetsService.finalizeBudget(id, file);
  }
}
