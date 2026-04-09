import { Module } from '@nestjs/common';
import { AdminNotesController } from './admin-notes.controller';
import { AdminNotesService } from './admin-notes.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [AdminNotesController],
  providers: [AdminNotesService],
  exports: [AdminNotesService],
})
export class AdminNotesModule {}
