import { Test, TestingModule } from '@nestjs/testing';
import { BudgetsController } from './budgets.controller';
import { BudgetsService } from './budgets.service';
import { AuthService } from '../auth/auth.service';

describe('BudgetsController', () => {
  let controller: BudgetsController;

  const mockBudgetsService = {
    createProposal: jest.fn(),
    findAllPaginated: jest.fn(),
    finalizeBudget: jest.fn(),
    updateBudgetAdmin: jest.fn(),
    createAdminProposal: jest.fn(),
    updateBudgetStatus: jest.fn(),
  };

  const mockAuthService = {
    validateSession: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [BudgetsController],
      providers: [
        {
          provide: BudgetsService,
          useValue: mockBudgetsService,
        },
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
      ],
    }).compile();

    controller = module.get<BudgetsController>(BudgetsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
