import {
  Controller,
  Get,
  Post,
  Param,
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
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';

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
@UseGuards(SupabaseAuthGuard, AdminGuard)
export class BudgetsController {
  constructor(private readonly budgetsService: BudgetsService) {}

  /**
   * Lista todos los presupuestos con información del usuario.
   */
  @Get()
  @ApiOperation({ summary: 'Listar todos los presupuestos' })
  @ApiResponse({ status: 200, description: 'Lista de presupuestos' })
  @ApiResponse({ status: 403, description: 'Acceso denegado' })
  async findAll(): Promise<Record<string, unknown>[]> {
    return this.budgetsService.findAll();
  }

  /**
   * Finaliza un presupuesto: sube PDF, actualiza estado y notifica al cliente.
   */
  @Post(':id/finalize')
  @ApiOperation({ summary: 'Finalizar presupuesto con PDF' })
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
