import { Test, TestingModule } from '@nestjs/testing';
import { AdminSiteConfigController } from './admin-site-config.controller';
import { SiteConfigService } from './site-config.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { AuthService } from '../auth/auth.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('AdminSiteConfigController', () => {
  let controller: AdminSiteConfigController;
  let service: SiteConfigService;

  const mockSiteConfigService = {
    setConfig: jest.fn().mockResolvedValue({ key: 'test', value: 'val' }),
    getAllConfig: jest.fn().mockResolvedValue([{ key: 'test', value: 'val' }]),
    setConfigBatch: jest.fn().mockResolvedValue(1),
    deleteConfig: jest.fn().mockResolvedValue({ success: true }),
  };

  const mockGuard = {
    canActivate: jest.fn(() => true),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AdminSiteConfigController],
      providers: [
        { provide: SiteConfigService, useValue: mockSiteConfigService },
        { provide: AuthService, useValue: {} },
        { provide: SupabaseService, useValue: {} },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideGuard(AdminGuard)
      .useValue(mockGuard)
      .compile();

    controller = module.get<AdminSiteConfigController>(AdminSiteConfigController);
    service = module.get<SiteConfigService>(SiteConfigService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('getAll should call service.getAllConfig', async () => {
    await controller.getAll();
    expect(service.getAllConfig).toHaveBeenCalled();
  });

  it('upsert should call service.setConfig', async () => {
    await controller.upsert('test', 'val');
    expect(service.setConfig).toHaveBeenCalledWith('test', 'val');
  });

  it('upsertBatch should call service.setConfigBatch', async () => {
    await controller.upsertBatch({ k: 'v' });
    expect(service.setConfigBatch).toHaveBeenCalledWith({ k: 'v' });
  });

  it('remove should call service.deleteConfig', async () => {
    await controller.remove('test');
    expect(service.deleteConfig).toHaveBeenCalledWith('test');
  });
});
