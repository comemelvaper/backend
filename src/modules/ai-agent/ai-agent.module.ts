import { Module } from '@nestjs/common';
import { AiAgentService } from './ai-agent.service';
import { AiAgentController } from './ai-agent.controller';
import { AiToolsService } from './ai-tools.service';
import { AiSessionService } from './ai-session.service';
import { AiSystemPromptBuilder } from './ai-system-prompt.builder';
import { SupabaseModule } from '../../common/supabase/supabase.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [SupabaseModule, NotificationsModule, AuthModule],
  controllers: [AiAgentController],
  providers: [
    AiAgentService,
    AiToolsService,
    AiSessionService,
    AiSystemPromptBuilder,
  ],
  exports: [AiAgentService],
})
export class AiAgentModule {}
