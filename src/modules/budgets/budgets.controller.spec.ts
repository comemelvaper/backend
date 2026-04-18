import { Test, TestingModule } from '@nestjs/testing';
import { BudgetsController } from './budgets.controller';
import { BudgetsService } from './budgets.service';
import { AuthService } from '../auth/auth.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('BudgetsController', () => {
  let controller: BudgetsController;
  let module: TestingModule;

  const mockBudgetsService = {
    createProposal: jest.fn(),
    findAllPaginated: jest.fn(),
    updateBudgetAdmin: jest.fn(),
    createAdminProposal: jest.fn(),
    updateBudgetStatus: jest.fn(),
    adminUploadPdf: jest.fn(),
    sendFinalPdf: jest.fn(),
    requestRevision: jest.fn(),
  };

  const mockAuthService = {
    validateSession: jest.fn(),
  };

  const mockSupabaseService = {
    getClient: jest.fn(),
    getAdminClient: jest.fn().mockReturnValue({
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: null, error: null }),
      }),
    }),
  };

  beforeEach(async () => {
    module = await Test.createTestingModule({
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
        {
          provide: SupabaseService,
          useValue: mockSupabaseService,
        },
      ],
    }).compile();

    controller = module.get<BudgetsController>(BudgetsController);
  });

  afterEach(async () => {
    await module.close();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
