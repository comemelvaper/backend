import { Module } from '@nestjs/common';
import { SpecialEventsController } from './special-events.controller';
import { SpecialEventsService } from './special-events.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [SpecialEventsController],
  providers: [SpecialEventsService],
  exports: [SpecialEventsService],
})
export class SpecialEventsModule {}
