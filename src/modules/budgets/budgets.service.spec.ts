import { Test, TestingModule } from '@nestjs/testing';
import { InternalServerErrorException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BudgetsService } from './budgets.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../../common/services/audit.service';
import { PdfService } from '../pdf/pdf.service';
import { BudgetsRepository } from './repositories/budgets.repository';
import { BudgetEmailLogRepository } from './repositories/budget-email-log.repository';
import { BudgetsTokenService } from './services/budgets-token.service';
import { BudgetResponseTokenService } from './services/budget-response-token.service';
import { BudgetsStripeService } from './services/budgets-stripe.service';
import { BudgetsStorageService } from './services/budgets-storage.service';
import { BudgetStateService } from './services/budget-state.service';

describe('BudgetsService', () => {
  let service: BudgetsService;
  let module: TestingModule;
  let mockConfigService: Record<string, jest.Mock>;
  let mockSupabaseService: Record<string, jest.Mock>;
  let mockNotifications: Record<string, jest.Mock>;
  let mockAudit: Record<string, jest.Mock>;
  let mockPdfService: Record<string, jest.Mock>;
  let mockBudgetsRepository: Record<string, jest.Mock>;
  let mockEmailLogRepository: Record<string, jest.Mock>;
  let mockTokenService: Record<string, jest.Mock>;
  let mockResponseTokenService: Record<string, jest.Mock>;
  let mockStripeService: Record<string, jest.Mock>;
  let mockStorageService: Record<string, jest.Mock>;
  let mockStateService: Record<string, jest.Mock>;

  const buildMockClient = (overrides: Record<string, unknown> = {}): Record<string, unknown> => {
    const storageFrom = jest.fn().mockReturnValue({
      upload: jest.fn().mockResolvedValue({ error: null }),
      createSignedUrl: jest.fn().mockResolvedValue({
        data: { signedUrl: 'https://storage.test/signed/file.pdf?token=xxx' },
        error: null,
      }),
    });
    const chain: Record<string, unknown> = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockResolvedValue({ data: [], error: null }),
      single: jest.fn().mockResolvedValue({ data: null, error: null }),
      maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
      rpc: jest.fn().mockResolvedValue({ data: null, error: null }),
      storage: { from: storageFrom },
      ...overrides,
    };
    return chain;
  };

  beforeEach(async () => {
    mockConfigService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'BUDGET_TOKEN_SECRET') return 'test-secret-key';
        return undefined;
      }),
    };

    mockSupabaseService = {
      getClient: jest.fn(),
      getAdminClient: jest.fn().mockReturnValue(buildMockClient()),
    };

    mockNotifications = {
      sendBudgetFinalized: jest.fn().mockResolvedValue(undefined),
      sendBudgetRequestConfirmation: jest.fn().mockResolvedValue(undefined),
      sendBudgetAccepted: jest.fn().mockResolvedValue(undefined),
      sendBudgetRejected: jest.fn().mockResolvedValue(undefined),
      sendAdminNotification: jest.fn().mockResolvedValue(undefined),
      sendAdminNewRequest: jest.fn().mockResolvedValue(undefined),
      sendBudgetCreatedClient: jest.fn().mockResolvedValue(undefined),
      sendBudgetCreatedAdmin: jest.fn().mockResolvedValue(undefined),
      sendBudgetReviewingClient: jest.fn().mockResolvedValue(undefined),
      sendBudgetAcceptedClient: jest.fn().mockResolvedValue(undefined),
      sendBudgetAcceptedAdmin: jest.fn().mockResolvedValue(undefined),
      sendBudgetRejectedAdmin: jest.fn().mockResolvedValue(undefined),
      sendBudgetInProgressClient: jest.fn().mockResolvedValue(undefined),
      sendBudgetCompletedClient: jest.fn().mockResolvedValue(undefined),
    };

    mockAudit = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    mockPdfService = {
      generateBudgetRequestPdf: jest.fn().mockResolvedValue(Buffer.from('pdf-request')),
      generateBudgetResponsePdf: jest.fn().mockResolvedValue(Buffer.from('pdf-response')),
      generateOrderSummaryPdf: jest.fn().mockResolvedValue(Buffer.from('pdf-order')),
      generateBudgetPreviewPdf: jest.fn().mockResolvedValue(Buffer.from('pdf-preview')),
    };

    mockBudgetsRepository = {
      findByIdWithProfile: jest.fn(),
      updateStatus: jest.fn().mockResolvedValue(undefined),
      updatePaymentIntent: jest.fn().mockResolvedValue(undefined),
      updatePdfUrl: jest.fn().mockResolvedValue(undefined),
      updateBudget: jest.fn(),
      createProposal: jest.fn(),
      deleteBudget: jest.fn().mockResolvedValue(undefined),
      getUserIdByEmail: jest.fn().mockResolvedValue(undefined),
    };

    mockEmailLogRepository = {
      create: jest.fn().mockResolvedValue(undefined),
      findByBudgetId: jest.fn().mockResolvedValue([]),
    };

    mockTokenService = {
      generateBudgetToken: jest.fn().mockReturnValue('token'),
      validateBudgetToken: jest.fn().mockReturnValue(true),
    };

    mockResponseTokenService = {
      generateToken: jest.fn().mockResolvedValue({ token: 'x'.repeat(64), expiresAt: new Date() }),
      validateToken: jest.fn().mockResolvedValue({ valid: true, budgetId: 'prop-1' }),
      invalidateToken: jest.fn().mockResolvedValue(undefined),
      // Atomic consume (W3 — added 2026-04-19). Respond flow llama a este.
      validateAndConsumeToken: jest.fn().mockResolvedValue({ id: 'prop-1', status: 'accepted' }),
    };

    mockStateService = {
      transition: jest.fn().mockResolvedValue({
        budget: { id: 'prop-1', status: 'accepted' },
      }),
      dispatchEmailsForClientResponse: jest.fn().mockResolvedValue(undefined),
    };

    mockStripeService = {
      createCheckoutSession: jest.fn().mockResolvedValue(null),
      createPaymentIntent: jest.fn().mockResolvedValue(null),
    };

    mockStorageService = {
      generateBudgetPdf: jest.fn().mockResolvedValue({
        path: 'path/to/file.pdf',
        url: 'https://example.com/file.pdf',
        buffer: Buffer.from('pdf'),
      }),
      // Resolver con undefined hace que el `if (!pdfBuffer) return` dentro del
      // setImmediate de createProposal/createGuestProposal haga short-circuit
      // y el spec no cuelgue ni falle con ".then of undefined".
      generateRequestPdfBuffer: jest.fn().mockResolvedValue(undefined),
      uploadRequestPdf: jest.fn().mockResolvedValue({ signedUrl: 'https://example.com/req.pdf' }),
      uploadAdminPdf: jest.fn().mockResolvedValue({
        filePath: 'admin/path.pdf',
        signedUrl: 'https://example.com/admin.pdf',
      }),
      uploadFinalBudgetPdf: jest.fn().mockResolvedValue({
        filePath: 'finalized/budget_prop-1_123.pdf',
        signedUrl: 'https://example.com/final.pdf',
      }),
      uploadQuoteImages: jest.fn().mockResolvedValue([]),
      getAdminPdfSignedUrl: jest.fn().mockResolvedValue('https://example.com/signed.pdf'),
    };

    module = await Test.createTestingModule({
      providers: [
        BudgetsService,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: SupabaseService, useValue: mockSupabaseService },
        { provide: NotificationsService, useValue: mockNotifications },
        { provide: AuditService, useValue: mockAudit },
        { provide: PdfService, useValue: mockPdfService },
        { provide: BudgetsRepository, useValue: mockBudgetsRepository },
        { provide: BudgetEmailLogRepository, useValue: mockEmailLogRepository },
        { provide: BudgetsTokenService, useValue: mockTokenService },
        { provide: BudgetResponseTokenService, useValue: mockResponseTokenService },
        { provide: BudgetsStripeService, useValue: mockStripeService },
        { provide: BudgetsStorageService, useValue: mockStorageService },
        { provide: BudgetStateService, useValue: mockStateService },
      ],
    }).compile();

    service = module.get<BudgetsService>(BudgetsService);
  });

  afterEach(async () => {
    await module.close();
  });

  it('deberia estar definido', () => {
    expect(service).toBeDefined();
  });

  // ─── createProposal ─────────────────────────────────────────────────────

  describe('createProposal()', () => {
    it('deberia crear una propuesta de presupuesto correctamente', async () => {
      const mockProposal = {
        id: 'prop-1',
        user_id: 'user-1',
        title: 'Tazas evento',
        description: 'Quiero 50 tazas para boda',
        status: 'requested',
        profiles: { email: 'juan@test.com', full_name: 'Juan' },
        guest_email: null,
        guest_name: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      mockBudgetsRepository['createProposal']!.mockResolvedValue(mockProposal);
      mockBudgetsRepository['findByIdWithProfile']!.mockResolvedValue(mockProposal);

      const result = await service.createProposal(
        'user-1',
        'Tazas evento',
        'Quiero 50 tazas para boda',
      );

      expect(result).toBeDefined();
      expect(mockBudgetsRepository['createProposal']).toHaveBeenCalled();
    });

    it('deberia lanzar InternalServerErrorException cuando falla el insert', async () => {
      mockBudgetsRepository['createProposal']!.mockRejectedValue(
        new InternalServerErrorException('Insert failed'),
      );

      await expect(service.createProposal('user-1', 'Titulo', 'Descripcion')).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  // ─── respondToBudget (token validation via BudgetsTokenService) ──────────

  describe('respondToBudget()', () => {
    const mockProposal = {
      id: 'prop-1',
      title: 'Test',
      status: 'prepared',
      guest_email: null,
      guest_name: null,
      profiles: { email: 'test@test.com', full_name: 'Test User' },
      final_price: null,
    };

    it('deberia aceptar un budget con token valido', async () => {
      mockTokenService['validateBudgetToken']!.mockReturnValue(true);
      mockBudgetsRepository['findByIdWithProfile']!.mockResolvedValue(mockProposal);

      await service.respondToBudget('prop-1', 'accept', 'valid-token');

      expect(mockBudgetsRepository['updateStatus']).toHaveBeenCalledWith('prop-1', 'accepted');
      expect(mockNotifications['sendBudgetAccepted']).toHaveBeenCalledWith(
        'test@test.com',
        'Test User',
        'PROP-1',
      );
    });

    it('deberia rechazar un budget con token valido', async () => {
      mockTokenService['validateBudgetToken']!.mockReturnValue(true);
      mockBudgetsRepository['findByIdWithProfile']!.mockResolvedValue(mockProposal);

      await service.respondToBudget('prop-1', 'reject', 'valid-token');

      expect(mockBudgetsRepository['updateStatus']).toHaveBeenCalledWith('prop-1', 'rejected');
      expect(mockNotifications['sendBudgetRejected']).toHaveBeenCalledWith(
        'test@test.com',
        'Test User',
        'PROP-1',
      );
    });

    it('deberia lanzar BadRequestException con token invalido', async () => {
      mockTokenService['validateBudgetToken']!.mockReturnValue(false);

      await expect(service.respondToBudget('prop-1', 'accept', 'invalid-token')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ─── getEmailHistory ────────────────────────────────────────────────────

  describe('getEmailHistory()', () => {
    it('deberia devolver el historico de emails del presupuesto', async () => {
      const mockLog = [
        {
          id: 'log-1',
          budget_id: 'prop-1',
          to_email: 'cliente@test.com',
          subject: 'Tu presupuesto para "Test" está listo',
          status: 'sent' as const,
          error_message: null,
          sent_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
        },
      ];
      mockEmailLogRepository['findByBudgetId']!.mockResolvedValue(mockLog);

      const result = await service.getEmailHistory('prop-1');

      expect(result).toEqual(mockLog);
      expect(mockEmailLogRepository['findByBudgetId']).toHaveBeenCalledWith('prop-1');
    });
  });
});
