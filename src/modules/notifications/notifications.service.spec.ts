import { Test, TestingModule } from '@nestjs/testing';
import { NotificationsService } from './notifications.service';
import { EmailQueueService } from './email-queue.service';
import { SiteConfigService } from '../site-config/site-config.service';
import { ConfigService } from '@nestjs/config';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let emailQueue: any;
  let siteConfig: any;
  let configService: any;

  beforeEach(async () => {
    emailQueue = {
      enqueue: jest.fn().mockResolvedValue(undefined),
      sendDirectWithAttachment: jest.fn().mockResolvedValue(undefined),
    };
    siteConfig = {
      getConfig: jest.fn().mockResolvedValue('admin@test.com'),
    };
    configService = {
      get: jest.fn((key: string) => {
        if (key === 'ADMIN_EMAILS') return 'env@test.com';
        return null;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: EmailQueueService, useValue: emailQueue },
        { provide: SiteConfigService, useValue: siteConfig },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);
  });

  it('should call enqueue for all standard notification methods', async () => {
    const methods = [
      () => service.sendWelcomeRegistration('e', 'n'),
      () => service.sendVerificationEmail('e', 'n', 'l'),
      () => service.sendBudgetRequested('e', 'n', 't'),
      () => service.sendBudgetRequestConfirmation('e', 'n', 't'),
      () => service.sendBudgetAccepted('e', 'n', 'r'),
      () => service.sendBudgetRejected('e', 'n', 'r'),
      () => service.sendBudgetReviewingClient('e', 'n', 't', 'r'),
      () => service.sendBudgetAcceptedClient('e', 'n', 't', 'r'),
      () => service.sendBudgetInProgressClient('e', 'n', 't', 'r'),
      () => service.sendBudgetCompletedClient('e', 'n', 't', 'r'),
      () => service.sendPaymentFailed('e', 'n', 'o'),
      () => service.sendOrderConfirmation('e', 'n', 'o', 100, []),
      () => service.sendOrderReady('e', 'n', 'o'),
      () => service.sendOrderShipped('e', 'n', 'o'),
      () => service.sendOrderDelivered('e', 'n', 'o'),
      () => service.sendConversationReply('e', 'n', 'm'),
      () => service.sendCustomRequestResponse('e', 'n', 'a', 10),
      () => service.sendProductUpdateNotification('e', 's', 'p', 'new_product'),
    ];

    for (const method of methods) {
      await method();
    }
    expect(emailQueue.enqueue).toHaveBeenCalledTimes(methods.length);
  });

  it('should call enqueue for admin notification methods', async () => {
    const adminMethods = [
      () => service.sendAdminNewRequest('c', 'p'),
      () => service.sendBudgetCreatedAdmin('c', 'e', 't', 'r'),
      () => service.sendBudgetAcceptedAdmin('c', 't', 'r'),
      () => service.sendBudgetRejectedAdmin('c', 't', 'r'),
      () => service.sendAdminNewOrder('c', 'o', 100, []),
      () => service.sendAdminNotification('msg'),
    ];

    for (const method of adminMethods) {
      await method();
    }
    // Each admin method calls enqueue once per admin email (1 in this test)
    expect(emailQueue.enqueue).toHaveBeenCalledTimes(adminMethods.length);
  });

  it('should handle direct email with attachment in sendBudgetCreatedClient', async () => {
    await service.sendBudgetCreatedClient('e', 'n', 't', 'r', new Uint8Array([1]));
    expect(emailQueue.sendDirectWithAttachment).toHaveBeenCalled();
  });

  it('should handle direct email with attachment in sendBudgetFinalized', async () => {
    await service.sendBudgetFinalized('e', 'n', 't', 'u', new Uint8Array([1]));
    expect(emailQueue.sendDirectWithAttachment).toHaveBeenCalled();
  });

  it('should handle enqueue in sendBudgetFinalized if no buffer', async () => {
    await service.sendBudgetFinalized('e', 'n', 't', 'u');
    expect(emailQueue.enqueue).toHaveBeenCalled();
  });

  it('should handle dispute email', async () => {
    await service.sendDisputeEmail({
      orderId: 'o',
      reference: 'r',
      userId: 'u',
      reason: 'other',
      description: 'd',
    });
    expect(emailQueue.enqueue).toHaveBeenCalled();
  });

  it('getAdminEmail should return first email', async () => {
    const email = await (service as any).getAdminEmail();
    expect(email).toBe('env@test.com');
  });
});
