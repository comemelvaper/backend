import { Module } from '@nestjs/common';
import { BudgetsController } from './budgets.controller';
import { BudgetsService } from './budgets.service';
import { AuthModule } from '../auth/auth.module';

import { BudgetsRepository } from './repositories/budgets.repository';
import { BudgetEmailLogRepository } from './repositories/budget-email-log.repository';
import { BudgetsTokenService } from './services/budgets-token.service';
import { BudgetsStripeService } from './services/budgets-stripe.service';
import { BudgetsStorageService } from './services/budgets-storage.service';

@Module({
  imports: [AuthModule],
  controllers: [BudgetsController],
  providers: [
    BudgetsService,
    BudgetsRepository,
    BudgetEmailLogRepository,
    BudgetsTokenService,
    BudgetsStripeService,
    BudgetsStorageService,
  ],
})
export class BudgetsModule {}
