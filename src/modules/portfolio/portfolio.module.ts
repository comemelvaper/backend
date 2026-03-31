import { Module } from '@nestjs/common';
import { PortfolioController } from './portfolio.controller';
import { AdminPortfolioController } from './admin-portfolio.controller';
import { PortfolioService } from './portfolio.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [PortfolioController, AdminPortfolioController],
  providers: [PortfolioService],
})
export class PortfolioModule {}
