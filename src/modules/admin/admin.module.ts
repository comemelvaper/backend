import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { AuthModule } from '../auth/auth.module';
import { UploadModule } from '../upload/upload.module';
import { CouponsModule } from '../coupons/coupons.module';
import { SiteConfigModule } from '../site-config/site-config.module';

@Module({
  imports: [AuthModule, UploadModule, CouponsModule, SiteConfigModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
