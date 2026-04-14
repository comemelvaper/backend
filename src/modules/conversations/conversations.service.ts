import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import type {
  DbConversation,
  DbConversationMessage,
} from '../../common/interfaces/database.interfaces';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';

@Injectable()
export class ConversationsService {
  private readonly logger = new Logger(ConversationsService.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /**
   * Get conversations: user gets own, admin gets all.
   */
  async findConversations(
    userId: string,
    role: string,
    pagination: PaginationDto,
  ): Promise<PaginatedResponse<DbConversation>> {
    const client = this.supabaseService.getAdminClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let countQuery = client
      .from('conversations')
      .select('id', { count: 'exact', head: true });
    let dataQuery = client
      .from('conversations')
      .select('id, user_id, subject, status, created_at, updated_at');

    if (role !== 'admin') {
      countQuery = countQuery.eq('user_id', userId);
      dataQuery = dataQuery.eq('user_id', userId);
    }

    const { count } = await countQuery;
    const { data, error } = await dataQuery
      .order('updated_at', { ascending: false })
      .range(from, to);

    if (error) {
      this.logger.error(`Error fetching conversations: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al cargar las conversaciones. Intentá de nuevo.',
      );
    }

    const total = count ?? 0;
    return {
      data: (data ?? []) as DbConversation[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Get messages for a conversation. Validates access. Supports pagination.
   */
  async getMessages(
    conversationId: string,
    userId: string,
    role: string,
    pagination: PaginationDto,
  ): Promise<PaginatedResponse<DbConversationMessage>> {
    const client = this.supabaseService.getAdminClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 50;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    // Verify access
    const { data: conversation, error: convError } = await client
      .from('conversations')
      .select('id, user_id')
      .eq('id', conversationId)
      .single();

    if (convError || !conversation)
      throw new NotFoundException('Conversación no encontrada');
    if (role !== 'admin' && conversation.user_id !== userId) {
      throw new ForbiddenException('No tenés acceso a esta conversación');
    }

    const { count } = await client
      .from('conversation_messages')
      .select('id', { count: 'exact', head: true })
      .eq('conversation_id', conversationId);

    const { data, error } = await client
      .from('conversation_messages')
      .select(
        'id, conversation_id, sender_id, sender_role, content, read, created_at',
      )
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })
      .range(from, to);

    if (error) {
      this.logger.error(`Error fetching messages: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al cargar los mensajes. Intentá de nuevo.',
      );
    }

    const total = count ?? 0;
    return {
      data: (data ?? []) as DbConversationMessage[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Create a new conversation (user only).
   */
  async create(
    userId: string,
    subject: string,
    initialMessage: string,
  ): Promise<DbConversation> {
    const client = this.supabaseService.getAdminClient();

    const { data: conversation, error: convError } = await client
      .from('conversations')
      .insert({
        user_id: userId,
        subject,
        status: 'open',
      })
      .select('id, user_id, subject, status, created_at, updated_at')
      .single();

    if (convError) {
      this.logger.error(`Error creating conversation: ${convError.message}`);
      throw new InternalServerErrorException(
        'Error al crear la conversación. Intentá de nuevo.',
      );
    }

    const typedConv = conversation as DbConversation;

    // Insert initial message
    const { error: msgError } = await client
      .from('conversation_messages')
      .insert({
        conversation_id: typedConv.id,
        sender_id: userId,
        sender_role: 'user',
        content: initialMessage,
        read: false,
      });

    if (msgError) {
      this.logger.error(`Error creating initial message: ${msgError.message}`);
    }

    // Notify admin(s)
    this.notificationsService
      .sendAdminNotification(
        `Nueva conversación: "${subject}" — un cliente te escribió.`,
      )
      .catch((e) => this.logger.error(`Email error: ${e}`));

    return typedConv;
  }

  /**
   * Send a message in a conversation. Validates access.
   */
  async sendMessage(
    conversationId: string,
    senderId: string,
    senderRole: 'user' | 'admin',
    content: string,
  ): Promise<DbConversationMessage> {
    const client = this.supabaseService.getAdminClient();

    // Verify conversation exists and sender has access
    const { data: conversation, error: convError } = await client
      .from('conversations')
      .select('id, user_id')
      .eq('id', conversationId)
      .single();

    if (convError || !conversation)
      throw new NotFoundException('Conversación no encontrada');
    if (senderRole !== 'admin' && conversation.user_id !== senderId) {
      throw new ForbiddenException('No tenés acceso a esta conversación');
    }

    const { data: message, error } = await client
      .from('conversation_messages')
      .insert({
        conversation_id: conversationId,
        sender_id: senderId,
        sender_role: senderRole,
        content,
        read: false,
      })
      .select(
        'id, conversation_id, sender_id, sender_role, content, read, created_at',
      )
      .single();

    if (error) {
      this.logger.error(`Error sending message: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al enviar el mensaje. Intentá de nuevo.',
      );
    }

    // Update conversation updated_at
    await client
      .from('conversations')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', conversationId);

    // Send email notification
    if (senderRole === 'admin') {
      // Admin replied → notify client
      const { data: profile } = await client
        .from('profiles')
        .select('email, full_name')
        .eq('id', conversation.user_id)
        .single();

      if (profile) {
        this.notificationsService
          .sendConversationReply(
            profile.email,
            profile.full_name ?? 'Cliente',
            content,
          )
          .catch((e) => this.logger.error(`Email error: ${e}`));
      }
    } else {
      // Client sent message → notify admin(s)
      this.notificationsService
        .sendAdminNotification(
          `Nuevo mensaje en conversación — un cliente respondió.`,
        )
        .catch((e) => this.logger.error(`Email error: ${e}`));
    }

    return message as DbConversationMessage;
  }

  /**
   * Cuenta los mensajes no leídos enviados por usuarios (perspectiva admin).
   * Un mensaje es "no leído para el admin" cuando sender_role = 'user' y read = false.
   */
  async getAdminUnreadCount(): Promise<number> {
    const client = this.supabaseService.getAdminClient();
    const { count, error } = await client
      .from('conversation_messages')
      .select('id', { count: 'exact', head: true })
      .eq('sender_role', 'user')
      .eq('read', false);

    if (error) {
      this.logger.error(`Error fetching unread count: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al obtener mensajes no leídos.',
      );
    }

    return count ?? 0;
  }

  /**
   * Mark messages as read.
   */
  async markAsRead(
    conversationId: string,
    userId: string,
    role: string,
  ): Promise<{ updated: number }> {
    const client = this.supabaseService.getAdminClient();

    // Verify access
    const { data: conversation, error: convError } = await client
      .from('conversations')
      .select('id, user_id')
      .eq('id', conversationId)
      .single();

    if (convError || !conversation)
      throw new NotFoundException('Conversación no encontrada');
    if (role !== 'admin' && conversation.user_id !== userId) {
      throw new ForbiddenException('No tenés acceso a esta conversación');
    }

    // Mark messages from the OTHER party as read
    const otherRole = role === 'admin' ? 'user' : 'admin';
    const { data, error } = await client
      .from('conversation_messages')
      .update({ read: true })
      .eq('conversation_id', conversationId)
      .eq('sender_role', otherRole)
      .eq('read', false)
      .select('id');

    if (error) {
      this.logger.error(`Error marking messages as read: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al marcar los mensajes como leídos.',
      );
    }

    return { updated: data?.length ?? 0 };
  }
}
