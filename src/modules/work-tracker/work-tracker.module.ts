import { Module } from '@nestjs/common';
import { WorkTrackerController } from './work-tracker.controller';
import { WorkTrackerService } from './work-tracker.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [WorkTrackerController],
  providers: [WorkTrackerService],
})
export class WorkTrackerModule {}
