import { Module, Global } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { EmailQueueService } from './email-queue.service';
// import { AiAgentModule } from '../ai-agent/ai-agent.module';
import { SiteConfigModule } from '../site-config/site-config.module';

@Global()
@Module({
  imports: [/* AiAgentModule, */ SiteConfigModule],
  providers: [NotificationsService, EmailQueueService],
  exports: [NotificationsService, EmailQueueService],
})
export class NotificationsModule {}
