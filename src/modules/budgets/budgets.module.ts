import { Module } from '@nestjs/common';
import { BudgetsController } from './budgets.controller';
import { BudgetsService } from './budgets.service';
import { AuthModule } from '../auth/auth.module';

import { BudgetsRepository } from './repositories/budgets.repository';
import { BudgetEmailLogRepository } from './repositories/budget-email-log.repository';
import { BudgetsTokenService } from './services/budgets-token.service';
import { BudgetResponseTokenService } from './services/budget-response-token.service';
import { BudgetsStripeService } from './services/budgets-stripe.service';
import { BudgetsStorageService } from './services/budgets-storage.service';
import { BudgetStateService } from './services/budget-state.service';

@Module({
  imports: [AuthModule],
  controllers: [BudgetsController],
  providers: [
    BudgetsService,
    BudgetsRepository,
    BudgetEmailLogRepository,
    BudgetsTokenService,
    BudgetResponseTokenService,
    BudgetsStripeService,
    BudgetsStorageService,
    BudgetStateService,
  ],
})
export class BudgetsModule {}
