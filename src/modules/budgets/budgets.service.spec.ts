import { Test, TestingModule } from '@nestjs/testing';
import {
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BudgetsService } from './budgets.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../../common/services/audit.service';
import { PdfService } from '../pdf/pdf.service';

describe('BudgetsService', () => {
  let service: BudgetsService;
  let module: TestingModule;
  let mockConfigService: Record<string, jest.Mock>;
  let mockSupabaseService: Record<string, jest.Mock>;
  let mockNotifications: Record<string, jest.Mock>;
  let mockAudit: Record<string, jest.Mock>;
  let mockPdfService: Record<string, jest.Mock>;

  const buildMockClient = (
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> => {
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
    };

    mockAudit = {
      log: jest.fn().mockResolvedValue(undefined),
    };

    mockPdfService = {
      generateBudgetRequestPdf: jest
        .fn()
        .mockResolvedValue(Buffer.from('pdf-request')),
      generateBudgetResponsePdf: jest
        .fn()
        .mockResolvedValue(Buffer.from('pdf-response')),
      generateOrderSummaryPdf: jest
        .fn()
        .mockResolvedValue(Buffer.from('pdf-order')),
    };

    module = await Test.createTestingModule({
      providers: [
        BudgetsService,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: SupabaseService, useValue: mockSupabaseService },
        { provide: NotificationsService, useValue: mockNotifications },
        { provide: AuditService, useValue: mockAudit },
        { provide: PdfService, useValue: mockPdfService },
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
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const client = buildMockClient({
        single: jest
          .fn()
          .mockResolvedValue({ data: mockProposal, error: null }),
      });
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      const result = await service.createProposal(
        'user-1',
        'Tazas evento',
        'Quiero 50 tazas para boda',
      );

      expect(result).toBeDefined();
      expect(client.from).toHaveBeenCalledWith('design_proposals');
    });

    it('deberia lanzar InternalServerErrorException cuando falla el insert', async () => {
      const client = buildMockClient({
        single: jest.fn().mockResolvedValue({
          data: null,
          error: { message: 'Insert failed' },
        }),
      });
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await expect(
        service.createProposal('user-1', 'Titulo', 'Descripcion'),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  // ─── finalizeBudget ──────────────────────────────────────────────────────

  describe('finalizeBudget()', () => {
    it('deberia finalizar el presupuesto y generar PDF cuando no hay budgetUrl', async () => {
      const mockProposal = {
        id: 'prop-1',
        user_id: 'user-1',
        title: 'Tazas evento',
        description: 'Quiero 50 tazas',
        status: 'requested',
        profiles: { email: 'juan@test.com', full_name: 'Juan' },
        guest_email: null,
        guest_name: null,
        budget_url: null,
        final_price: null,
        proposed_details: null,
        created_at: new Date().toISOString(),
      };

      // First call: fetch proposal (single), second call: update (eq)
      let fromCallIndex = 0;
      const client = {
        from: jest.fn().mockImplementation(() => {
          fromCallIndex++;
          if (fromCallIndex === 1) {
            // Fetch proposal
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  single: jest
                    .fn()
                    .mockResolvedValue({ data: mockProposal, error: null }),
                }),
              }),
            };
          }
          if (fromCallIndex === 2) {
            // generateBudgetPdf uploads — this is storage, handled below
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  single: jest
                    .fn()
                    .mockResolvedValue({ data: mockProposal, error: null }),
                }),
              }),
              update: jest.fn().mockReturnValue({
                eq: jest.fn().mockResolvedValue({ error: null }),
              }),
            };
          }
          return {
            update: jest.fn().mockReturnValue({
              eq: jest.fn().mockResolvedValue({ error: null }),
            }),
          };
        }),
        storage: {
          from: jest.fn().mockReturnValue({
            upload: jest.fn().mockResolvedValue({ error: null }),
            createSignedUrl: jest.fn().mockResolvedValue({
              data: { signedUrl: 'https://storage.test/signed/budget.pdf?token=xxx' },
              error: null,
            }),
          }),
        },
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      // Set BUDGET_TOKEN_SECRET for HMAC generation
      const originalSecret = process.env['BUDGET_TOKEN_SECRET'];
      process.env['BUDGET_TOKEN_SECRET'] = 'test-secret-key';

      try {
        const result = await service.finalizeBudget('prop-1', {
          description: 'Presupuesto personalizado',
          finalPrice: 500,
        });

        expect(result.message).toContain('finalizado');
        expect(result.url).toBeDefined();
      } finally {
        if (originalSecret) {
          process.env['BUDGET_TOKEN_SECRET'] = originalSecret;
        } else {
          delete process.env['BUDGET_TOKEN_SECRET'];
        }
      }
    });

    it('deberia lanzar NotFoundException cuando no existe el presupuesto', async () => {
      const client = buildMockClient({
        single: jest
          .fn()
          .mockResolvedValue({ data: null, error: { message: 'Not found' } }),
      });
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await expect(
        service.finalizeBudget('nonexistent', {
          description: 'Test',
          finalPrice: 100,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ─── HMAC token generation/verification ──────────────────────────────────

  describe('generateBudgetToken / validateBudgetToken (via respondToBudget)', () => {
    it('deberia aceptar un budget con token HMAC valido', async () => {
      const originalSecret = process.env['BUDGET_TOKEN_SECRET'];
      process.env['BUDGET_TOKEN_SECRET'] = 'test-secret-key';

      try {
        // Generate a valid token
        const token = (
          service as unknown as {
            generateBudgetToken: (id: string, action: string) => string;
          }
        ).generateBudgetToken('prop-1', 'accept');

        const mockProposal = {
          id: 'prop-1',
          title: 'Test',
          guest_email: null,
          guest_name: null,
          profiles: { email: 'test@test.com', full_name: 'Test User' },
        };

        let fromCallIndex = 0;
        const client = {
          from: jest.fn().mockImplementation(() => {
            fromCallIndex++;
            if (fromCallIndex === 1) {
              // Fetch proposal for client info
              return {
                select: jest.fn().mockReturnValue({
                  eq: jest.fn().mockReturnValue({
                    single: jest
                      .fn()
                      .mockResolvedValue({ data: mockProposal, error: null }),
                  }),
                }),
              };
            }
            // Update status
            return {
              update: jest.fn().mockReturnValue({
                eq: jest.fn().mockResolvedValue({ error: null }),
              }),
            };
          }),
        };
        mockSupabaseService.getAdminClient.mockReturnValue(client);

        await service.respondToBudget('prop-1', 'accept', token);

        expect(client.from).toHaveBeenCalledWith('design_proposals');
        expect(mockNotifications.sendBudgetAccepted).toHaveBeenCalledWith(
          'test@test.com',
          'Test User',
          'PROP-1',
        );
      } finally {
        if (originalSecret) {
          process.env['BUDGET_TOKEN_SECRET'] = originalSecret;
        } else {
          delete process.env['BUDGET_TOKEN_SECRET'];
        }
      }
    });

    it('deberia rechazar un budget con token HMAC valido', async () => {
      const originalSecret = process.env['BUDGET_TOKEN_SECRET'];
      process.env['BUDGET_TOKEN_SECRET'] = 'test-secret-key';

      try {
        const token = (
          service as unknown as {
            generateBudgetToken: (id: string, action: string) => string;
          }
        ).generateBudgetToken('prop-1', 'reject');

        const mockProposal = {
          id: 'prop-1',
          title: 'Test',
          guest_email: null,
          guest_name: null,
          profiles: { email: 'test@test.com', full_name: 'Test User' },
        };

        let fromCallIndex = 0;
        const client = {
          from: jest.fn().mockImplementation(() => {
            fromCallIndex++;
            if (fromCallIndex === 1) {
              return {
                select: jest.fn().mockReturnValue({
                  eq: jest.fn().mockReturnValue({
                    single: jest
                      .fn()
                      .mockResolvedValue({ data: mockProposal, error: null }),
                  }),
                }),
              };
            }
            return {
              update: jest.fn().mockReturnValue({
                eq: jest.fn().mockResolvedValue({ error: null }),
              }),
            };
          }),
        };
        mockSupabaseService.getAdminClient.mockReturnValue(client);

        await service.respondToBudget('prop-1', 'reject', token);

        expect(client.from).toHaveBeenCalledWith('design_proposals');
        expect(mockNotifications.sendBudgetRejected).toHaveBeenCalledWith(
          'test@test.com',
          'Test User',
          'PROP-1',
        );
      } finally {
        if (originalSecret) {
          process.env['BUDGET_TOKEN_SECRET'] = originalSecret;
        } else {
          delete process.env['BUDGET_TOKEN_SECRET'];
        }
      }
    });

    it('deberia lanzar BadRequestException con token invalido', async () => {
      const originalSecret = process.env['BUDGET_TOKEN_SECRET'];
      process.env['BUDGET_TOKEN_SECRET'] = 'test-secret-key';

      try {
        await expect(
          service.respondToBudget('prop-1', 'accept', 'invalid-token'),
        ).rejects.toThrow(BadRequestException);
      } finally {
        if (originalSecret) {
          process.env['BUDGET_TOKEN_SECRET'] = originalSecret;
        } else {
          delete process.env['BUDGET_TOKEN_SECRET'];
        }
      }
    });

    it('deberia lanzar BadRequestException con action invalida', async () => {
      const originalSecret = process.env['BUDGET_TOKEN_SECRET'];
      process.env['BUDGET_TOKEN_SECRET'] = 'test-secret-key';

      try {
        const token = (
          service as unknown as {
            generateBudgetToken: (id: string, action: string) => string;
          }
        ).generateBudgetToken('prop-1', 'accept');
        await expect(
          service.respondToBudget('prop-1', 'delete', token),
        ).rejects.toThrow(BadRequestException);
      } finally {
        if (originalSecret) {
          process.env['BUDGET_TOKEN_SECRET'] = originalSecret;
        } else {
          delete process.env['BUDGET_TOKEN_SECRET'];
        }
      }
    });
  });

  // ─── adminRespondToBudget ────────────────────────────────────────────────

  describe('adminRespondToBudget()', () => {
    it('deberia generar PDF, subir y actualizar propuesta', async () => {
      const originalSecret = process.env['BUDGET_TOKEN_SECRET'];
      process.env['BUDGET_TOKEN_SECRET'] = 'test-secret-key';

      try {
        const mockProposal = {
          id: 'prop-1',
          user_id: 'user-1',
          title: 'Tazas evento',
          description: 'Test',
          status: 'requested',
          profiles: { email: 'juan@test.com', full_name: 'Juan' },
          guest_email: null,
          guest_name: null,
        };

        let fromCallIndex = 0;
        const client = {
          from: jest.fn().mockImplementation(() => {
            fromCallIndex++;
            if (fromCallIndex === 1) {
              // Fetch proposal
              return {
                select: jest.fn().mockReturnValue({
                  eq: jest.fn().mockReturnValue({
                    single: jest
                      .fn()
                      .mockResolvedValue({ data: mockProposal, error: null }),
                  }),
                }),
              };
            }
            // Update proposal
            return {
              update: jest.fn().mockReturnValue({
                eq: jest.fn().mockResolvedValue({ error: null }),
              }),
            };
          }),
          storage: {
            from: jest.fn().mockReturnValue({
              upload: jest.fn().mockResolvedValue({ error: null }),
              createSignedUrl: jest.fn().mockResolvedValue({
                data: { signedUrl: 'https://storage.test/signed/admin-budget.pdf?token=xxx' },
                error: null,
              }),
            }),
          },
        };
        mockSupabaseService.getAdminClient.mockReturnValue(client);

        const result = await service.adminRespondToBudget('prop-1', {
          items: [{ name: 'Taza', quantity: 10, unitPrice: 15 }],
          totalPrice: 150,
          notes: 'Incluye personalización',
          discount: 10,
        });

        expect(result.message).toContain('enviado');
        expect(result.pdfUrl).toBe('https://storage.test/signed/admin-budget.pdf?token=xxx');
        expect(mockPdfService.generateBudgetResponsePdf).toHaveBeenCalledWith(
          expect.objectContaining({
            clientName: 'Juan',
            totalPrice: 150,
          }),
        );
        expect(mockAudit.log).toHaveBeenCalledWith(
          null,
          'budget_admin_response',
          'design_proposals',
          'prop-1',
          undefined,
          expect.objectContaining({ price: 150 }),
        );
      } finally {
        if (originalSecret) {
          process.env['BUDGET_TOKEN_SECRET'] = originalSecret;
        } else {
          delete process.env['BUDGET_TOKEN_SECRET'];
        }
      }
    });

    it('deberia lanzar NotFoundException cuando la propuesta no existe', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: null,
                error: { message: 'Not found' },
              }),
            }),
          }),
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await expect(
        service.adminRespondToBudget('nonexistent', {
          items: [],
          totalPrice: 100,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('deberia lanzar InternalServerErrorException cuando falla el upload del PDF', async () => {
      const originalSecret = process.env['BUDGET_TOKEN_SECRET'];
      process.env['BUDGET_TOKEN_SECRET'] = 'test-secret-key';

      try {
        const mockProposal = {
          id: 'prop-1',
          user_id: 'user-1',
          title: 'Test',
          description: 'Test',
          status: 'requested',
          profiles: { email: 'test@test.com', full_name: 'Test' },
          guest_email: null,
          guest_name: null,
        };

        const client = {
          from: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                single: jest
                  .fn()
                  .mockResolvedValue({ data: mockProposal, error: null }),
              }),
            }),
          }),
          storage: {
            from: jest.fn().mockReturnValue({
              upload: jest.fn().mockResolvedValue({
                error: { message: 'Upload failed' },
              }),
              createSignedUrl: jest.fn(),
            }),
          },
        };
        mockSupabaseService.getAdminClient.mockReturnValue(client);

        await expect(
          service.adminRespondToBudget('prop-1', {
            items: [{ name: 'Test', quantity: 1, unitPrice: 10 }],
            totalPrice: 10,
          }),
        ).rejects.toThrow(InternalServerErrorException);
      } finally {
        if (originalSecret) {
          process.env['BUDGET_TOKEN_SECRET'] = originalSecret;
        } else {
          delete process.env['BUDGET_TOKEN_SECRET'];
        }
      }
    });
  });

  // ─── findAllPaginated ────────────────────────────────────────────────────

  describe('findAllPaginated()', () => {
    it('deberia devolver presupuestos paginados', async () => {
      const mockData = [{ id: 'p1', title: 'Budget 1', status: 'requested' }];

      let callCount = 0;
      const client = {
        from: jest.fn().mockImplementation(() => {
          callCount++;
          if (callCount === 1) {
            return { select: jest.fn().mockResolvedValue({ count: 1 }) };
          }
          return {
            select: jest.fn().mockReturnValue({
              order: jest.fn().mockReturnValue({
                range: jest
                  .fn()
                  .mockResolvedValue({ data: mockData, error: null }),
              }),
            }),
          };
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      const result = await service.findAllPaginated({ page: 1, limit: 10 });

      expect(result.data).toHaveLength(1);
      expect(result.meta.page).toBe(1);
      expect(result.meta.total).toBe(1);
    });
  });
});
