import { Module, Global } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { EmailQueueService } from './email-queue.service';

@Global()
@Module({
  providers: [NotificationsService, EmailQueueService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
