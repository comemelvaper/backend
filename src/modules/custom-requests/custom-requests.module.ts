import { Module } from '@nestjs/common';
import { CustomRequestsController } from './custom-requests.controller';
import { AdminCustomRequestsController } from './admin-custom-requests.controller';
import { CustomRequestsService } from './custom-requests.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [CustomRequestsController, AdminCustomRequestsController],
  providers: [CustomRequestsService],
})
export class CustomRequestsModule {}
