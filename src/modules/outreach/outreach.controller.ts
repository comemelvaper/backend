import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import {
  OutreachService,
  OutreachCampaign,
  OutreachCompany,
  CampaignLogEvent,
} from './outreach.service';
import {
  ImportCompaniesDto,
  LaunchCampaignDto,
  CreateCompanyDto,
} from './dto/outreach.dto';
import { OutreachFilterDto } from './dto/outreach-filter.dto';
import type { PaginatedResponse } from '../../common/dto/pagination.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';

@ApiTags('Outreach')
@Controller('admin/outreach')
@UseGuards(SupabaseAuthGuard, AdminGuard)
export class OutreachController {
  constructor(private readonly outreach: OutreachService) {}

  // ─── Companies ─────────────────────────────────────────────────────────

  @Get('companies')
  @ApiOperation({ summary: 'Listar empresas de outreach (paginado)' })
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  async getCompanies(
    @Query() filter: OutreachFilterDto,
  ): Promise<PaginatedResponse<OutreachCompany>> {
    return this.outreach.getCompanies(filter);
  }

  @Post('companies/import')
  @ApiOperation({ summary: 'Importar lista de empresas (JSON array)' })
  @ApiResponse({ status: 201 })
  async importCompanies(
    @Body() dto: ImportCompaniesDto,
  ): Promise<{ imported: number }> {
    return this.outreach.importCompanies(dto);
  }

  @Post('companies')
  @ApiOperation({ summary: 'Añadir empresa individual' })
  async addCompany(
    @Body() dto: CreateCompanyDto,
  ): Promise<{ success: boolean; message: string }> {
    await this.outreach.importCompanies({ companies: [dto] });
    return { success: true, message: 'Empresa añadida' };
  }

  @Delete('companies/:id')
  @ApiOperation({ summary: 'Eliminar empresa' })
  @ApiResponse({ status: 200, description: 'Empresa eliminada' })
  async deleteCompany(@Param('id') id: string): Promise<{ message: string }> {
    await this.outreach.deleteCompany(id);
    return { message: 'Empresa eliminada' };
  }

  // ─── Campaigns ─────────────────────────────────────────────────────────

  @Get('campaigns')
  @ApiOperation({ summary: 'Listar campañas (paginado)' })
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  async getCampaigns(
    @Query() filter: OutreachFilterDto,
  ): Promise<PaginatedResponse<OutreachCampaign>> {
    return this.outreach.getCampaigns(filter);
  }

  @Post('campaigns')
  @ApiOperation({ summary: 'Lanzar campaña de email con AI' })
  async launchCampaign(
    @Body() dto: LaunchCampaignDto,
  ): Promise<OutreachCampaign> {
    return this.outreach.launchCampaign(dto);
  }

  @Get('campaigns/:id/logs')
  @ApiOperation({ summary: 'Historial de logs de una campaña' })
  async getCampaignLogs(@Param('id') id: string): Promise<CampaignLogEvent[]> {
    return this.outreach.getCampaignLogs(id);
  }

  // ─── SSE Real-time logs ─────────────────────────────────────────────────

  @Get('campaigns/:id/stream')
  @ApiOperation({
    summary: 'SSE: stream de logs en tiempo real de una campaña',
  })
  streamCampaignLogs(
    @Param('id') id: string,
    @Req() req: Request,
    @Res() res: Response,
  ): void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const allowedOrigins = [
      'https://www.martasubliarte.com',
      'https://martasubliarte.com',
    ];
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    }

    res.flushHeaders();

    const stream = this.outreach.getOrCreateStream(id);
    const sub = stream.subscribe({
      next: (event) => {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      },
      error: () => res.end(),
      complete: () => {
        res.write(`data: ${JSON.stringify({ type: 'complete' })}\n\n`);
        res.end();
      },
    });

    res.on('close', () => sub.unsubscribe());
  }
}
