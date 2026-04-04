import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { ChatSession, ConversationMessage } from './ai-tools.service';

const MAX_MESSAGES_PER_SESSION = 20;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours (DB-backed)
const CLEANUP_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

@Injectable()
export class AiSessionService {
  private readonly logger = new Logger(AiSessionService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly notifications: NotificationsService,
  ) {
    setInterval(() => this.cleanupSessions(), CLEANUP_INTERVAL_MS);
  }

  async loadOrCreateSession(sessionId: string): Promise<ChatSession> {
    const client = this.supabase.getAdminClient();
    const { data, error } = await client
      .from('chat_sessions')
      .select(
        'id, messages, client_name, client_email, notified_admin, created_at, last_activity',
      )
      .eq('id', sessionId)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error loading session ${sessionId}: ${error.message}`);
    }

    if (data) {
      const row = data as Record<string, unknown>;
      return {
        id: row.id as string,
        messages: (row.messages as ConversationMessage[]) ?? [],
        client_name: (row.client_name as string) ?? null,
        client_email: (row.client_email as string) ?? null,
        notified_admin: (row.notified_admin as boolean) ?? false,
        created_at: row.created_at as string,
        last_activity: row.last_activity as string,
      };
    }

    const now = new Date().toISOString();
    const newSession: ChatSession = {
      id: sessionId,
      messages: [],
      client_name: null,
      client_email: null,
      notified_admin: false,
      created_at: now,
      last_activity: now,
    };

    const { error: insertError } = await client.from('chat_sessions').insert({
      id: sessionId,
      messages: [],
      notified_admin: false,
    });

    if (insertError) {
      this.logger.error(
        `Error creating session ${sessionId}: ${insertError.message}`,
      );
    }

    return newSession;
  }

  async saveSession(session: ChatSession): Promise<void> {
    const client = this.supabase.getAdminClient();
    const { error } = await client
      .from('chat_sessions')
      .update({
        messages: session.messages as unknown as Record<string, unknown>[],
        client_name: session.client_name,
        client_email: session.client_email,
        notified_admin: session.notified_admin,
        last_activity: new Date().toISOString(),
      })
      .eq('id', session.id);

    if (error) {
      this.logger.error(`Error saving session ${session.id}: ${error.message}`);
    }
  }

  async clearSession(sessionId: string): Promise<void> {
    const client = this.supabase.getAdminClient();
    await client.from('chat_sessions').delete().eq('id', sessionId);
  }

  trimMessages(messages: ConversationMessage[]): void {
    while (messages.length > MAX_MESSAGES_PER_SESSION) {
      messages.shift();
    }
  }

  private async cleanupSessions(): Promise<void> {
    const client = this.supabase.getAdminClient();
    const cutoff = new Date(Date.now() - SESSION_TTL_MS).toISOString();

    const { data: expiredSessions } = await client
      .from('chat_sessions')
      .select('id, messages, client_name, client_email')
      .lt('last_activity', cutoff);

    if (expiredSessions) {
      for (const session of expiredSessions as Array<{
        id: string;
        messages: ConversationMessage[];
        client_name: string | null;
        client_email: string | null;
      }>) {
        if (session.messages && session.messages.length >= 4) {
          this.sendConversationSummary(session).catch((err) =>
            this.logger.error(`Summary email failed: ${err}`),
          );
        }
      }
    }

    const { data, error } = await client
      .from('chat_sessions')
      .delete()
      .lt('last_activity', cutoff)
      .select('id');

    if (error) {
      this.logger.error(`Session cleanup error: ${error.message}`);
      return;
    }

    const cleaned = (data as Array<{ id: string }>)?.length ?? 0;
    if (cleaned > 0) {
      this.logger.log(`Cleaned up ${cleaned} expired chat sessions from DB`);
    }
  }

  private async sendConversationSummary(session: {
    id: string;
    messages: ConversationMessage[];
    client_name: string | null;
    client_email: string | null;
  }): Promise<void> {
    const client = session.client_name ?? 'Anonimo';
    const email = session.client_email ?? 'No proporcionado';
    const msgCount = session.messages.length;
    const timestamp = new Date().toLocaleString('es-ES', {
      timeZone: 'Europe/Madrid',
    });

    const userMessages = session.messages
      .filter((m) => m.role === 'user')
      .map((m) => m.content);
    const assistantMessages = session.messages
      .filter((m) => m.role === 'assistant')
      .map((m) => m.content);

    const allText = session.messages
      .map((m) => m.content)
      .join(' ')
      .toLowerCase();
    const topics: string[] = [];
    if (allText.includes('presupuesto') || allText.includes('precio'))
      topics.push('Presupuesto/Precios');
    if (
      allText.includes('pedido') ||
      allText.includes('comprar') ||
      allText.includes('quiero')
    )
      topics.push('Interes de compra');
    if (
      allText.includes('boda') ||
      allText.includes('bautizo') ||
      allText.includes('comunion')
    )
      topics.push('Evento especial');
    if (
      allText.includes('pagar') ||
      allText.includes('bizum') ||
      allText.includes('transferencia')
    )
      topics.push('Pago');
    if (allText.includes('envio') || allText.includes('entrega'))
      topics.push('Envio/Entrega');
    if (allText.includes('diseno') || allText.includes('personaliz'))
      topics.push('Personalizacion');
    if (allText.includes('cupon') || allText.includes('descuento'))
      topics.push('Descuentos');

    const lastUserMsg = userMessages[userMessages.length - 1] ?? '';
    const lastBotMsg = assistantMessages[assistantMessages.length - 1] ?? '';

    const summary = `Resumen de conversacion con el chatbot

Cliente: ${client}
Email: ${email}
Mensajes: ${msgCount}
Fecha: ${timestamp}

Temas detectados: ${topics.length > 0 ? topics.join(', ') : 'Consulta general'}

Primeras palabras del cliente:
"${userMessages[0]?.substring(0, 200) ?? 'N/A'}"

Ultimo mensaje del cliente:
"${lastUserMsg.substring(0, 200)}"

Ultima respuesta del bot:
"${lastBotMsg.substring(0, 300)}"

${topics.includes('Interes de compra') ? '⚠️ ACCION REQUERIDA: El cliente mostro interes de compra. Revisar si se creo un pedido o hacer seguimiento.' : ''}
${topics.includes('Presupuesto/Precios') ? '💰 El cliente pidio informacion de precios. Verificar si necesita seguimiento.' : ''}`;

    await this.notifications.sendAdminNotification(summary);
  }
}
