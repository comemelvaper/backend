import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { AuthModule } from '../auth/auth.module';
import { UploadModule } from '../upload/upload.module';
import { CouponsModule } from '../coupons/coupons.module';

@Module({
  imports: [AuthModule, UploadModule, CouponsModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
