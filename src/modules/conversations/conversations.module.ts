import { Module } from '@nestjs/common';
import { ConversationsController } from './conversations.controller';
import { AdminConversationsController } from './admin-conversations.controller';
import { ConversationsService } from './conversations.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [ConversationsController, AdminConversationsController],
  providers: [ConversationsService],
})
export class ConversationsModule {}
