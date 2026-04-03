import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Query,
  Headers,
  UnauthorizedException,
  ForbiddenException,
  Logger,
  Req,
  OnModuleInit,
} from '@nestjs/common';
import { UseGuards } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { AiAgentService } from './ai-agent.service';
import { ConfigService } from '@nestjs/config';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { ChatDto } from './dto/chat.dto';
import {
  SoftAuthGuard,
  SupabaseAuthGuard,
} from '../auth/guards/auth.guard';

interface WhatsAppRawBodyRequest {
  rawBody?: Buffer;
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
export class AiAgentController implements OnModuleInit {
  private readonly logger = new Logger(AiAgentController.name);

  constructor(
    private readonly aiAgentService: AiAgentService,
    private readonly configService: ConfigService,
    private readonly supabaseService: SupabaseService,
  ) {}

  /**
   * Warn if WHATSAPP_APP_SECRET is missing in production.
   * The webhook handler at verifyWebhookSignature() already returns 401 without this secret.
   * Crashing the whole app at startup for a missing integration secret is too aggressive —
   * the security boundary is enforced per-request, not at module init.
   */
  onModuleInit(): void {
    const isProd = this.configService.get<string>('NODE_ENV') === 'production';
    if (isProd) {
      const appSecret = this.configService.get<string>('WHATSAPP_APP_SECRET');
      if (!appSecret) {
        console.warn(
          '[AiAgentController] WARNING: WHATSAPP_APP_SECRET is not set. ' +
            'WhatsApp webhook signature verification is disabled — all webhook calls will return 401.',
        );
      }
    }
  }

  @Post('chat')
  @UseGuards(SoftAuthGuard)
  @Throttle({ short: { ttl: 60000, limit: 15 } })
  @ApiOperation({
    summary: 'Enviar mensaje al chatbot con historial de conversacion',
  })
  async chat(
    @Body() body: ChatDto,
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
  @UseGuards(SupabaseAuthGuard)
  @ApiOperation({ summary: 'Limpiar sesion de chat' })
  async clearSession(
    @Body('sessionId') sessionId: string,
  ): Promise<{ status: string }> {
    await this.aiAgentService.clearSession(sessionId);
    return { status: 'ok' };
  }

  /** Legacy endpoint — kept for backwards compatibility */
  @Post('query')
  @UseGuards(SoftAuthGuard)
  @Throttle({ short: { ttl: 60000, limit: 10 } })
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
  @Throttle({ short: { ttl: 60000, limit: 30 } })
  @ApiOperation({ summary: 'Manejo de mensajes entrantes de WhatsApp' })
  async handleWhatsApp(
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Body() body: { entry?: WhatsAppEntry[] },
    @Req() req: WhatsAppRawBodyRequest,
  ): Promise<{ status: string }> {
    this.verifyWhatsAppSignature(signature, req.rawBody);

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

  private verifyWhatsAppSignature(
    signature: string | undefined,
    rawBody: Buffer | undefined,
  ): void {
    const appSecret = this.configService.get<string>('WHATSAPP_APP_SECRET');

    if (!appSecret) {
      const isProd =
        this.configService.get<string>('NODE_ENV') === 'production';
      if (isProd) {
        throw new ForbiddenException(
          'WHATSAPP_APP_SECRET is required in production',
        );
      }
      this.logger.warn(
        'WHATSAPP_APP_SECRET not set — skipping signature verification (dev mode)',
      );
      return;
    }

    if (!signature || !rawBody) {
      throw new ForbiddenException(
        'Missing WhatsApp webhook signature or body',
      );
    }

    const expectedSignature =
      'sha256=' + createHmac('sha256', appSecret).update(rawBody).digest('hex');

    const sigBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expectedSignature);

    if (
      sigBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(sigBuffer, expectedBuffer)
    ) {
      throw new ForbiddenException('Invalid WhatsApp webhook signature');
    }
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

      const adminClient = this.supabaseService.getAdminClient();
      const { data: profile } = await adminClient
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
