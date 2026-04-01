import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AiToolsService, type UserContext } from './ai-tools.service';
import { AiSessionService } from './ai-session.service';
import { AiSystemPromptBuilder } from './ai-system-prompt.builder';

interface ToolResult {
  type: 'tool_result';
  tool_use_id: string;
  content: string;
}

const MAX_TOOL_ROUNDS = 5;

@Injectable()
export class AiAgentService {
  private readonly logger = new Logger(AiAgentService.name);
  private anthropic: Anthropic | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly supabase: SupabaseService,
    private readonly notifications: NotificationsService,
    private readonly aiTools: AiToolsService,
    private readonly aiSession: AiSessionService,
    private readonly promptBuilder: AiSystemPromptBuilder,
  ) {
    const apiKey = this.configService.get<string>('ANTHROPIC_API_KEY');
    if (apiKey) {
      this.anthropic = new Anthropic({ apiKey });
    } else {
      this.logger.warn('ANTHROPIC_API_KEY not set — chatbot is disabled');
    }
  }

  // ---------- Public API ----------

  async chat(
    sessionId: string,
    query: string,
    userContext?: UserContext,
  ): Promise<{ answer: string; suggestions: string[] }> {
    if (!this.anthropic) {
      return {
        answer:
          'El chatbot no esta configurado. Contacta a Marta directamente por WhatsApp al +34 676 791 445.',
        suggestions: [],
      };
    }

    const session = await this.aiSession.loadOrCreateSession(sessionId);

    // Notify admin on first user message in session
    if (!session.notified_admin && session.messages.length === 0) {
      session.notified_admin = true;
      await this.aiSession.saveSession(session);
      this.notifyAdminNewChat(query, userContext).catch((err) =>
        this.logger.error(`Admin notification failed: ${err}`),
      );
    }

    session.messages.push({ role: 'user', content: query });
    this.aiSession.trimMessages(session.messages);

    const systemPrompt = this.promptBuilder.buildSystemPrompt(userContext);
    const anthropicMessages = session.messages.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    try {
      const assistantText = await this.runWithTools(
        systemPrompt,
        anthropicMessages,
        userContext,
      );

      session.messages.push({ role: 'assistant', content: assistantText });
      this.aiSession.trimMessages(session.messages);

      await this.aiSession.saveSession(session);

      const suggestions = this.promptBuilder.generateSuggestions(
        assistantText,
        query,
      );
      return { answer: assistantText, suggestions };
    } catch (error) {
      this.logger.error('Anthropic error:', error);

      this.notifications
        .sendAdminNotification(
          `El chatbot no pudo responder a: "${query}" — Error: ${error instanceof Error ? error.message : 'Unknown'}`,
        )
        .catch(() => {});

      const fallback =
        'Disculpa, hubo un error al procesar tu consulta. Puedes contactar a Marta directamente por WhatsApp: +34 676 791 445.';
      session.messages.push({ role: 'assistant', content: fallback });
      await this.aiSession.saveSession(session);
      return { answer: fallback, suggestions: [] };
    }
  }

  async clearSession(sessionId: string): Promise<void> {
    await this.aiSession.clearSession(sessionId);
  }

  // ---------- Tool Execution Loop ----------

  private async runWithTools(
    systemPrompt: string,
    messages: Array<{ role: 'user' | 'assistant'; content: string }>,
    userContext?: UserContext,
  ): Promise<string> {
    let currentMessages: Anthropic.MessageParam[] = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));
    let rounds = 0;

    while (rounds < MAX_TOOL_ROUNDS) {
      rounds++;

      const response = await this.anthropic!.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 1024,
        system: systemPrompt,
        tools: this.aiTools.getToolDefinitions(),
        messages: currentMessages,
      });

      if (response.stop_reason === 'tool_use') {
        const toolUseBlocks = response.content.filter(
          (block) => block.type === 'tool_use',
        );

        const toolResults: ToolResult[] = await Promise.all(
          toolUseBlocks.map(async (toolBlock) => {
            const tb = toolBlock as unknown as {
              id: string;
              name: string;
              input: Record<string, unknown>;
            };
            const result = await this.aiTools.executeTool(
              tb.name,
              tb.input,
              userContext,
            );
            return {
              type: 'tool_result' as const,
              tool_use_id: tb.id,
              content: result,
            };
          }),
        );

        currentMessages = [
          ...currentMessages,
          {
            role: 'assistant' as const,
            content:
              response.content as unknown as Anthropic.ContentBlockParam[],
          },
          {
            role: 'user' as const,
            content: toolResults as unknown as Anthropic.ToolResultBlockParam[],
          },
        ];
        continue;
      }

      const textBlock = response.content.find(
        (block): block is Anthropic.TextBlock => block.type === 'text',
      );
      return (
        textBlock?.text ?? 'No pude generar una respuesta. Intentalo de nuevo.'
      );
    }

    return 'Disculpa, la consulta fue demasiado compleja. Contacta a Marta por WhatsApp: +34 676 791 445.';
  }

  // ---------- Admin Notification ----------

  private async notifyAdminNewChat(
    firstMessage: string,
    userContext?: UserContext,
  ): Promise<void> {
    const who = userContext?.user
      ? `${userContext.user.full_name} (${userContext.user.email})`
      : 'Usuario anonimo';

    const timestamp = new Date().toLocaleString('es-ES', {
      timeZone: 'Europe/Madrid',
    });

    await this.notifications.sendAdminNotification(
      `Nuevo chat iniciado por ${who} a las ${timestamp}.\nPrimer mensaje: "${firstMessage}"`,
    );
  }

  // ---------- Legacy compatibility ----------

  async getCatalogInsight(query: string): Promise<string> {
    const result = await this.chat('legacy-' + Date.now(), query);
    return result.answer;
  }

  async processWhatsAppMessage(message: string, from: string): Promise<string> {
    const client = this.supabase.getAdminClient();
    const { data: profile } = await client
      .from('profiles')
      .select('id, full_name, email')
      .eq('phone', from)
      .single();

    const userContext: UserContext = {
      user: profile as
        | { id: string; full_name: string; email: string }
        | undefined,
      phone: from,
    };

    const result = await this.chat(`whatsapp-${from}`, message, userContext);
    return result.answer;
  }
}
