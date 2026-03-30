import { Test, TestingModule } from '@nestjs/testing';
import { BudgetsService } from './budgets.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../../common/services/audit.service';
import { PdfService } from '../pdf/pdf.service';

describe('BudgetsService', () => {
  let service: BudgetsService;
  let module: TestingModule;

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        BudgetsService,
        {
          provide: SupabaseService,
          useValue: {
            getClient: jest.fn(),
          },
        },
        {
          provide: NotificationsService,
          useValue: {
            send: jest.fn(),
          },
        },
        {
          provide: AuditService,
          useValue: {
            record: jest.fn(),
          },
        },
        {
          provide: PdfService,
          useValue: {
            generateBudgetRequestPdf: jest.fn(),
            generateBudgetResponsePdf: jest.fn(),
            generateOrderSummaryPdf: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<BudgetsService>(BudgetsService);
  });

  afterEach(async () => {
    await module.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
