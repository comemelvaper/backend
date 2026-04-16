import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthRateLimitService } from './services/auth-rate-limit.service';
import { Auth2FAService } from './services/auth-2fa.service';
import { SessionStoreModule } from '../../common/session-store/session-store.module';
import { SupabaseAuthGuard, AdminGuard, SoftAuthGuard } from './guards/auth.guard';

@Module({
  imports: [SessionStoreModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthRateLimitService,
    Auth2FAService,
    SupabaseAuthGuard,
    AdminGuard,
    SoftAuthGuard,
  ],
  exports: [AuthService, SupabaseAuthGuard, AdminGuard, SoftAuthGuard],
})
export class AuthModule {}
