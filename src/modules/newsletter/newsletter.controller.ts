import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { NewsletterService } from './newsletter.service';
import { SubscribeDto, UnsubscribeDto } from './dto/subscribe.dto';
import { CreateCampaignDto, UpdateCampaignDto } from './dto/campaign.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';
import type {
  DbNewsletterSubscriber,
  DbNewsletterCampaign,
} from '../../common/interfaces/database.interfaces';

@ApiTags('Newsletter')
@Controller('newsletter')
export class NewsletterController {
  constructor(private readonly newsletterService: NewsletterService) {}

  /**
   * Subscribe to newsletter (public, no auth required).
   */
  @Post('subscribe')
  @Throttle({ short: { ttl: 900000, limit: 5 } })
  @ApiOperation({ summary: 'Suscribirse al newsletter (publico)' })
  @ApiResponse({ status: 201, description: 'Suscripcion confirmada' })
  async subscribe(@Body() dto: SubscribeDto): Promise<{ message: string }> {
    return this.newsletterService.subscribe(dto.email, dto.fullName);
  }

  /**
   * Unsubscribe from newsletter (public, no auth required).
   */
  @Post('unsubscribe')
  @Throttle({ short: { ttl: 900000, limit: 5 } })
  @ApiOperation({ summary: 'Desuscribirse del newsletter (publico)' })
  @ApiResponse({ status: 200, description: 'Desuscripcion confirmada' })
  async unsubscribe(@Body() dto: UnsubscribeDto): Promise<{ message: string }> {
    return this.newsletterService.unsubscribe(dto.email);
  }

  /**
   * Update subscriber preferences (public, email-based).
   */
  @Patch('preferences')
  @Throttle({ short: { ttl: 900000, limit: 10 } })
  @ApiOperation({ summary: 'Actualizar preferencias del newsletter (publico)' })
  @ApiResponse({ status: 200, description: 'Preferencias actualizadas' })
  async updatePreferences(
    @Body() dto: { email: string; preferences: unknown },
  ): Promise<{ message: string }> {
    return this.newsletterService.updatePreferences(dto.email, dto.preferences);
  }

  /**
   * List subscribers (admin only, paginated).
   */
  @Get('subscribers')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Listar suscriptores (admin, paginado)' })
  @ApiResponse({ status: 200, description: 'Lista de suscriptores' })
  async getSubscribers(
    @Query() pagination: PaginationDto,
    @Query('search') search?: string,
  ): Promise<PaginatedResponse<DbNewsletterSubscriber>> {
    return this.newsletterService.getSubscribers(pagination, search);
  }

  /**
   * List campaigns (admin only, paginated).
   */
  @Get('campaigns')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Listar campanas (admin, paginado)' })
  @ApiResponse({ status: 200, description: 'Lista de campanas' })
  async getCampaigns(
    @Query() pagination: PaginationDto,
  ): Promise<PaginatedResponse<DbNewsletterCampaign>> {
    return this.newsletterService.getCampaigns(pagination);
  }

  /**
   * Create a new campaign (admin only).
   */
  @Post('campaigns')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Crear campana (admin)' })
  @ApiResponse({ status: 201, description: 'Campana creada' })
  async createCampaign(
    @Body() dto: CreateCampaignDto,
  ): Promise<DbNewsletterCampaign & { message: string }> {
    const campaign = await this.newsletterService.createCampaign(
      dto.subject,
      dto.htmlContent,
      dto.signature,
      dto.plainText,
    );
    return { ...campaign, message: 'Campaña creada correctamente' };
  }

  /**
   * Update a draft campaign (admin only).
   */
  @Patch('campaigns/:id')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Actualizar campana borrador (admin)' })
  @ApiResponse({ status: 200, description: 'Campana actualizada' })
  async updateCampaign(
    @Param('id') id: string,
    @Body() dto: UpdateCampaignDto,
  ): Promise<DbNewsletterCampaign & { message: string }> {
    const campaign = await this.newsletterService.updateCampaign(id, dto);
    return { ...campaign, message: 'Campaña actualizada' };
  }

  /**
   * Send a campaign to all active subscribers (admin only).
   */
  @Post('campaigns/:id/send')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Enviar campana (admin)' })
  @ApiResponse({ status: 200, description: 'Campana enviada' })
  async sendCampaign(@Param('id') id: string): Promise<{ message: string }> {
    return this.newsletterService.sendCampaign(id);
  }

  /**
   * Render preview HTML for a campaign (admin only, stateless).
   * Returns full branded HTML so the admin can see exactly what subscribers receive.
   */
  @Post('campaigns/preview')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Vista previa renderizada de campaña (admin)' })
  @ApiResponse({ status: 200, description: 'HTML renderizado de la campaña' })
  previewCampaign(
    @Body() body: { htmlContent: string; signature?: string | null },
    @Res() res: Response,
  ): void {
    const html = this.newsletterService.previewCampaignHtml(
      body.htmlContent,
      body.signature,
    );
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  }

  /**
   * Get campaign stats (admin only).
   */
  @Get('campaigns/:id/stats')
  @UseGuards(SupabaseAuthGuard, AdminGuard)
  @ApiOperation({ summary: 'Estadisticas de campana (admin)' })
  @ApiResponse({ status: 200, description: 'Stats de campana' })
  async getCampaignStats(@Param('id') id: string): Promise<{
    totalRecipients: number;
    totalSent: number;
    totalFailed: number;
    status: string;
  }> {
    return this.newsletterService.getCampaignStats(id);
  }
}
