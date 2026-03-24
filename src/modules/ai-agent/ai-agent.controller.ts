import { Controller, Post, Get, Body, Query } from '@nestjs/common';
import { AiAgentService } from './ai-agent.service';
import { ApiTags, ApiOperation } from '@nestjs/swagger';

@ApiTags('AiAgent')
@Controller('ai-agent')
export class AiAgentController {
  constructor(private readonly aiAgentService: AiAgentService) {}

  @Post('query')
  @ApiOperation({ summary: 'Consultar dudas al Agente IA' })
  async query(@Body('query') query: string): Promise<{ answer: string }> {
    const answer = await this.aiAgentService.getCatalogInsight(query);
    return { answer };
  }

  @Get('whatsapp')
  @ApiOperation({ summary: 'Verificación del Webhook de WhatsApp' })
  verifyWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ): string {
    // Aquí validarías el token contra tu ENV
    return challenge;
  }

  @Post('whatsapp')
  @ApiOperation({ summary: 'Manejo de mensajes entrantes de WhatsApp' })
  async handleWhatsApp(
    @Body() body: Record<string, unknown>,
  ): Promise<{ status: string }> {
    // Lógica simplificada para Meta API
    const message = body.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (message) {
      const from = message.from;
      const text = message.text?.body;
      if (text) {
        await this.aiAgentService.processWhatsAppMessage(text, from);
      }
    }
    return { status: 'ok' };
  }
}
