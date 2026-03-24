import { Controller, Post, Body } from '@nestjs/common';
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
}
