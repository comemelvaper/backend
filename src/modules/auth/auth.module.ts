import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionStoreModule } from '../../common/session-store/session-store.module';
import {
  SupabaseAuthGuard,
  AdminGuard,
  SoftAuthGuard,
} from './guards/auth.guard';

@Module({
  imports: [SessionStoreModule],
  controllers: [AuthController],
  providers: [AuthService, SupabaseAuthGuard, AdminGuard, SoftAuthGuard],
  exports: [AuthService, SupabaseAuthGuard, AdminGuard, SoftAuthGuard],
})
export class AuthModule {}
