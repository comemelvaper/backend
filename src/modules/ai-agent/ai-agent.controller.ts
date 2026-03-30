import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Query,
  Headers,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { AiAgentService } from './ai-agent.service';
import { ConfigService } from '@nestjs/config';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { SupabaseService } from '../../common/supabase/supabase.service';

interface ChatRequestBody {
  query: string;
  sessionId: string;
}

interface ChatResponseBody {
  answer: string;
  suggestions: string[];
  sessionId: string;
}

interface WhatsAppEntry {
  changes?: Array<{
    value?: {
      messages?: Array<{
        from: string;
        text?: { body: string };
      }>;
    };
  }>;
}

@ApiTags('AiAgent')
@Controller('ai-agent')
export class AiAgentController {
  private readonly logger = new Logger(AiAgentController.name);

  constructor(
    private readonly aiAgentService: AiAgentService,
    private readonly configService: ConfigService,
    private readonly supabaseService: SupabaseService,
  ) {}

  @Post('chat')
  @ApiOperation({
    summary: 'Enviar mensaje al chatbot con historial de conversacion',
  })
  async chat(
    @Body() body: ChatRequestBody,
    @Headers('authorization') authHeader?: string,
  ): Promise<ChatResponseBody> {
    // Extract user context from auth token if present
    const userContext = authHeader
      ? await this.extractUserContext(authHeader)
      : undefined;

    const result = await this.aiAgentService.chat(
      body.sessionId,
      body.query,
      userContext,
    );

    return {
      ...result,
      sessionId: body.sessionId,
    };
  }

  @Delete('chat')
  @ApiOperation({ summary: 'Limpiar sesion de chat' })
  clearSession(@Body('sessionId') sessionId: string): { status: string } {
    this.aiAgentService.clearSession(sessionId);
    return { status: 'ok' };
  }

  /** Legacy endpoint — kept for backwards compatibility */
  @Post('query')
  @ApiOperation({ summary: 'Consultar dudas al Agente IA (legacy)' })
  async query(@Body('query') query: string): Promise<{ answer: string }> {
    const answer = await this.aiAgentService.getCatalogInsight(query);
    return { answer };
  }

  @Get('whatsapp')
  @ApiOperation({ summary: 'Verificacion del Webhook de WhatsApp' })
  verifyWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ): string {
    const verifyToken = this.configService.get<string>('WHATSAPP_VERIFY_TOKEN');
    if (mode === 'subscribe' && token === verifyToken) {
      return challenge;
    }
    throw new UnauthorizedException('Token de verificacion invalido');
  }

  @Post('whatsapp')
  @ApiOperation({ summary: 'Manejo de mensajes entrantes de WhatsApp' })
  async handleWhatsApp(
    @Body() body: { entry?: WhatsAppEntry[] },
  ): Promise<{ status: string }> {
    const entry = body.entry?.[0];
    const message = entry?.changes?.[0]?.value?.messages?.[0];
    if (message) {
      const from = message.from;
      const text = message.text?.body;
      if (text) {
        await this.aiAgentService.processWhatsAppMessage(text, from);
      }
    }
    return { status: 'ok' };
  }

  private async extractUserContext(
    authHeader: string,
  ): Promise<
    { user: { id: string; full_name: string; email: string } } | undefined
  > {
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7)
      : authHeader;

    if (!token) return undefined;

    try {
      const client = this.supabaseService.getClient();
      const { data, error } = await client.auth.getUser(token);
      if (error || !data.user) return undefined;

      const { data: profile } = await client
        .from('profiles')
        .select('full_name, email, phone')
        .eq('id', data.user.id)
        .maybeSingle();

      if (!profile) return undefined;

      return {
        user: {
          id: data.user.id,
          full_name: (profile as { full_name: string }).full_name ?? '',
          email: (profile as { email: string }).email ?? data.user.email ?? '',
        },
      };
    } catch (err) {
      this.logger.warn(
        `Failed to extract user context: ${err instanceof Error ? err.message : 'Unknown'}`,
      );
      return undefined;
    }
  }
}
