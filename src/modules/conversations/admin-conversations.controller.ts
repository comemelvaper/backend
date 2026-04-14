import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  UseInterceptors,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { NoCacheCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { AuditInterceptor } from '../../common/interceptors/audit.interceptor';
import { ConversationsService } from './conversations.service';
import { SendMessageDto } from './dto/send-message.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';
import type {
  DbConversation,
  DbConversationMessage,
} from '../../common/interfaces/database.interfaces';

interface AuthenticatedRequest {
  user: { id: string; profile: { role: string } };
}

/**
 * Admin alias controller: forwards /admin/conversations/* to ConversationsService.
 * The frontend calls /admin/conversations; the main controller lives at /conversations.
 */
@ApiTags('Admin Conversations')
@Controller('admin/conversations')
@UseGuards(SupabaseAuthGuard, AdminGuard)
@UseInterceptors(NoCacheCacheControlInterceptor, AuditInterceptor)
export class AdminConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Get('unread-count')
  @ApiOperation({ summary: 'Contar mensajes no leídos de usuarios (admin)' })
  @ApiResponse({ status: 200, description: 'Cantidad de mensajes no leídos' })
  async getUnreadCount(): Promise<{ count: number }> {
    const count = await this.conversationsService.getAdminUnreadCount();
    return { count };
  }

  @Get()
  @ApiOperation({ summary: 'Listar todas las conversaciones (admin)' })
  @ApiResponse({ status: 200, description: 'Lista de conversaciones' })
  async findAll(
    @Query() pagination: PaginationDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<PaginatedResponse<DbConversation>> {
    return this.conversationsService.findConversations(
      req.user.id,
      'admin',
      pagination,
    );
  }

  @Get(':id/messages')
  @ApiOperation({
    summary: 'Obtener mensajes de una conversación (admin, paginado)',
  })
  @ApiResponse({ status: 200, description: 'Mensajes de la conversación' })
  async getMessages(
    @Param('id') id: string,
    @Query() pagination: PaginationDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<PaginatedResponse<DbConversationMessage>> {
    return this.conversationsService.getMessages(
      id,
      req.user.id,
      'admin',
      pagination,
    );
  }

  @Post(':id/messages')
  @ApiOperation({ summary: 'Enviar mensaje como admin' })
  @ApiResponse({ status: 201, description: 'Mensaje enviado' })
  async sendMessage(
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<DbConversationMessage & { message: string }> {
    const msg = await this.conversationsService.sendMessage(
      id,
      req.user.id,
      'admin',
      dto.content,
    );
    return { ...msg, message: 'Mensaje enviado' };
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Marcar mensajes como leídos (admin)' })
  @ApiResponse({ status: 200, description: 'Mensajes marcados como leídos' })
  async markAsRead(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ updated: number }> {
    return this.conversationsService.markAsRead(id, req.user.id, 'admin');
  }
}
