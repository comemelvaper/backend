import { Test, TestingModule } from '@nestjs/testing';
import { AdminPortfolioController } from './admin-portfolio.controller';
import { PortfolioService } from './portfolio.service';
import { SocialSyncService } from './social-sync.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { AuthService } from '../auth/auth.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('AdminPortfolioController', () => {
  let controller: AdminPortfolioController;
  let service: PortfolioService;

  const mockPortfolioService = {
    findAll: jest.fn().mockResolvedValue({ data: [], meta: { total: 0 } }),
    create: jest.fn().mockResolvedValue({ id: '1', title: 'New' }),
    update: jest.fn().mockResolvedValue({ id: '1', title: 'Updated' }),
    remove: jest.fn().mockResolvedValue({ success: true }),
    saveSyncedItems: jest.fn().mockResolvedValue(0),
  };

  const mockSocialSyncService = {
    syncInstagram: jest.fn().mockResolvedValue([]),
    syncTikTok: jest.fn().mockResolvedValue([]),
    refreshInstagramToken: jest.fn().mockResolvedValue({ expires_in: 3600 }),
  };

  const mockGuard = {
    canActivate: jest.fn(() => true),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AdminPortfolioController],
      providers: [
        { provide: PortfolioService, useValue: mockPortfolioService },
        { provide: SocialSyncService, useValue: mockSocialSyncService },
        { provide: AuthService, useValue: { validateSession: jest.fn() } },
        { provide: SupabaseService, useValue: { getAdminClient: jest.fn() } },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideGuard(AdminGuard)
      .useValue(mockGuard)
      .compile();

    controller = module.get<AdminPortfolioController>(AdminPortfolioController);
    service = module.get<PortfolioService>(PortfolioService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('findAll should call service.findAll with pagination', async () => {
    const pagination = { page: 1, limit: 10 };
    await controller.findAll(pagination);
    expect(service.findAll).toHaveBeenCalledWith(pagination);
  });

  it('syncAll should call social services and saveSyncedItems', async () => {
    const result = await controller.syncAll();
    expect(mockSocialSyncService.syncInstagram).toHaveBeenCalled();
    expect(mockSocialSyncService.syncTikTok).toHaveBeenCalled();
    expect(result.success).toBeDefined();
  });
});
