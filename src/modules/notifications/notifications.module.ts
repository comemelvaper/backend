import { Module, Global } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { EmailQueueService } from './email-queue.service';
import { AiAgentModule } from '../ai-agent/ai-agent.module';

@Global()
@Module({
  imports: [AiAgentModule],
  providers: [NotificationsService, EmailQueueService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
