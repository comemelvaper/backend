import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ConversationsService } from './conversations.service';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { SupabaseAuthGuard } from '../auth/guards/auth.guard';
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

@ApiTags('Conversations')
@Controller('conversations')
@UseGuards(SupabaseAuthGuard)
export class ConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Get()
  @ApiOperation({
    summary: 'Listar conversaciones (usuario: propias, admin: todas)',
  })
  @ApiResponse({ status: 200, description: 'Lista de conversaciones' })
  async findAll(
    @Query() pagination: PaginationDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<PaginatedResponse<DbConversation>> {
    return this.conversationsService.findConversations(
      req.user.id,
      req.user.profile.role,
      pagination,
    );
  }

  @Get(':id/messages')
  @ApiOperation({ summary: 'Obtener mensajes de una conversación' })
  @ApiResponse({ status: 200, description: 'Mensajes de la conversación' })
  async getMessages(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<DbConversationMessage[]> {
    return this.conversationsService.getMessages(
      id,
      req.user.id,
      req.user.profile.role,
    );
  }

  @Post()
  @ApiOperation({ summary: 'Crear nueva conversación (usuario)' })
  @ApiResponse({ status: 201, description: 'Conversación creada' })
  async create(
    @Body() dto: CreateConversationDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<DbConversation> {
    return this.conversationsService.create(
      req.user.id,
      dto.subject,
      dto.message,
    );
  }

  @Post(':id/messages')
  @ApiOperation({ summary: 'Enviar mensaje en conversación' })
  @ApiResponse({ status: 201, description: 'Mensaje enviado' })
  async sendMessage(
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<DbConversationMessage> {
    const senderRole = req.user.profile.role === 'admin' ? 'admin' : 'user';
    return this.conversationsService.sendMessage(
      id,
      req.user.id,
      senderRole as 'user' | 'admin',
      dto.content,
    );
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Marcar mensajes como leídos' })
  @ApiResponse({ status: 200, description: 'Mensajes marcados como leídos' })
  async markAsRead(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ updated: number }> {
    return this.conversationsService.markAsRead(
      id,
      req.user.id,
      req.user.profile.role,
    );
  }
}
