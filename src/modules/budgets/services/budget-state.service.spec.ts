import { Test, TestingModule } from '@nestjs/testing';
import { BudgetStateService, ADMIN_TRANSITIONS } from './budget-state.service';
import { BudgetsRepository } from '../repositories/budgets.repository';
import { BudgetEmailLogRepository } from '../repositories/budget-email-log.repository';
import { BudgetResponseTokenService } from './budget-response-token.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { AuditService } from '../../../common/services/audit.service';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, NotFoundException } from '@nestjs/common';

describe('BudgetStateService', () => {
  let service: BudgetStateService;
  let repository: BudgetsRepository;
  let tokenService: BudgetResponseTokenService;
  let notificationsService: NotificationsService;
  let auditService: AuditService;

  const mockBudgetsRepository = {
    findByIdWithProfile: jest.fn(),
    updateStatus: jest.fn(),
  };

  const mockEmailLogRepository = {
    create: jest.fn(),
  };

  const mockTokenService = {
    generateToken: jest.fn(),
  };

  const mockNotificationsService = {
    sendBudgetReviewingClient: jest.fn().mockResolvedValue(undefined),
    sendBudgetFinalized: jest.fn().mockResolvedValue(undefined),
    sendBudgetAcceptedClient: jest.fn().mockResolvedValue(undefined),
    sendBudgetAcceptedAdmin: jest.fn().mockResolvedValue(undefined),
    sendBudgetRejectedAdmin: jest.fn().mockResolvedValue(undefined),
    sendBudgetInProgressClient: jest.fn().mockResolvedValue(undefined),
    sendBudgetCompletedClient: jest.fn().mockResolvedValue(undefined),
    sendAdminNotification: jest.fn().mockResolvedValue(undefined),
  };

  const mockAuditService = {
    log: jest.fn(),
  };

  const mockConfigService = {
    get: jest.fn().mockReturnValue('https://test.com'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BudgetStateService,
        { provide: BudgetsRepository, useValue: mockBudgetsRepository },
        { provide: BudgetEmailLogRepository, useValue: mockEmailLogRepository },
        { provide: BudgetResponseTokenService, useValue: mockTokenService },
        { provide: NotificationsService, useValue: mockNotificationsService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<BudgetStateService>(BudgetStateService);
    repository = module.get<BudgetsRepository>(BudgetsRepository);
    tokenService = module.get<BudgetResponseTokenService>(BudgetResponseTokenService);
    notificationsService = module.get<NotificationsService>(NotificationsService);
    auditService = module.get<AuditService>(AuditService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('transition', () => {
    const budgetId = 'b1';
    const mockProposal = {
      id: budgetId,
      status: 'requested',
      title: 'Test Budget',
      profiles: { email: 'client@test.com', full_name: 'Client Name' },
    };

    it('should throw NotFoundException if budget not found', async () => {
      mockBudgetsRepository.findByIdWithProfile.mockResolvedValue(null);
      await expect(service.transition(budgetId, 'reviewing', { actor: 'admin' })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException for invalid transitions', async () => {
      mockBudgetsRepository.findByIdWithProfile.mockResolvedValue(mockProposal);
      await expect(service.transition(budgetId, 'completed', { actor: 'admin' })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should skip transition if from === to', async () => {
      mockBudgetsRepository.findByIdWithProfile.mockResolvedValue(mockProposal);
      const result = await service.transition(budgetId, 'requested', { actor: 'admin' });
      expect(repository.updateStatus).not.toHaveBeenCalled();
      expect(result.budget.status).toBe('requested');
    });

    it('should successfully transition from requested to reviewing (admin)', async () => {
      mockBudgetsRepository.findByIdWithProfile.mockResolvedValue(mockProposal);
      mockBudgetsRepository.updateStatus.mockResolvedValue(undefined);
      mockNotificationsService.sendBudgetReviewingClient.mockResolvedValue(undefined);

      const result = await service.transition(budgetId, 'reviewing', { actor: 'admin' });

      expect(repository.updateStatus).toHaveBeenCalledWith(budgetId, 'reviewing');
      expect(auditService.log).toHaveBeenCalled();
      expect(mockNotificationsService.sendBudgetReviewingClient).toHaveBeenCalled();
      expect(result.budget.status).toBe('reviewing');
    });

    it('should handle prepared status and generate token (admin)', async () => {
      mockBudgetsRepository.findByIdWithProfile.mockResolvedValue({
        ...mockProposal,
        status: 'reviewing',
      });
      mockTokenService.generateToken.mockResolvedValue({ token: 't1' });

      const result = await service.transition(budgetId, 'prepared', { actor: 'admin' });

      expect(tokenService.generateToken).toHaveBeenCalledWith(budgetId);
      expect(result.respondUrl).toContain('token=t1');
      expect(mockNotificationsService.sendBudgetFinalized).toHaveBeenCalled();
    });

    it('should allow client to accept from prepared', async () => {
      mockBudgetsRepository.findByIdWithProfile.mockResolvedValue({
        ...mockProposal,
        status: 'prepared',
      });

      await service.transition(budgetId, 'accepted', { actor: 'client' });

      expect(repository.updateStatus).toHaveBeenCalledWith(budgetId, 'accepted');
      expect(mockNotificationsService.sendBudgetAcceptedClient).toHaveBeenCalled();
      expect(mockNotificationsService.sendBudgetAcceptedAdmin).toHaveBeenCalled();
    });

    it('should handle email failures gracefully using safeEmail', async () => {
      mockBudgetsRepository.findByIdWithProfile.mockResolvedValue(mockProposal);
      mockNotificationsService.sendBudgetReviewingClient.mockRejectedValue(new Error('SMTP Fail'));

      await service.transition(budgetId, 'reviewing', { actor: 'admin' });

      expect(mockEmailLogRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'failed',
          error_message: 'SMTP Fail',
        }),
      );
    });
  });

  describe('dispatchEmailsForClientResponse', () => {
    it('should dispatch emails and log audit without updating status', async () => {
      const budgetId = 'b1';
      const mockProposal = {
        id: budgetId,
        status: 'accepted',
        title: 'Test',
        profiles: { email: 'c@t.com' },
      };
      mockBudgetsRepository.findByIdWithProfile.mockResolvedValue(mockProposal);

      await service.dispatchEmailsForClientResponse(budgetId, 'accepted');

      expect(repository.updateStatus).not.toHaveBeenCalled();
      expect(mockNotificationsService.sendBudgetAcceptedClient).toHaveBeenCalled();
    });
  });
});
