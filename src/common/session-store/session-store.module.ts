import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { SessionStoreService } from './session-store.service';

@Module({
  imports: [SupabaseModule],
  providers: [SessionStoreService],
  exports: [SessionStoreService],
})
export class SessionStoreModule {}
