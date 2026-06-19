import { Test, TestingModule } from '@nestjs/testing';
import { PortfolioController } from './portfolio.controller';
import { PortfolioService } from './portfolio.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { AuthService } from '../auth/auth.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('PortfolioController', () => {
  let controller: PortfolioController;
  let service: PortfolioService;

  const mockPortfolioService = {
    findPublished: jest.fn().mockResolvedValue([{ id: '1', title: 'Work' }]),
    findAll: jest.fn().mockResolvedValue({ data: [], meta: { total: 0 } }),
    create: jest.fn().mockResolvedValue({ id: '2', title: 'New' }),
    update: jest.fn().mockResolvedValue({ id: '2', title: 'Updated' }),
    remove: jest.fn().mockResolvedValue({ success: true }),
  };

  const mockGuard = {
    canActivate: jest.fn(() => true),
  };

  // Mocks funcionales mínimos para satisfacer la inicialización del Guard
  const mockAuthService = { validateSession: jest.fn() };
  const mockSupabaseService = { getAdminClient: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PortfolioController],
      providers: [
        { provide: PortfolioService, useValue: mockPortfolioService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: SupabaseService, useValue: mockSupabaseService },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideGuard(AdminGuard)
      .useValue(mockGuard)
      .compile();

    controller = module.get<PortfolioController>(PortfolioController);
    service = module.get<PortfolioService>(PortfolioService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('findPublished should call service.findPublished', async () => {
    const result = await controller.findPublished();
    expect(service.findPublished).toHaveBeenCalled();
    expect(result).toHaveLength(1);
  });
});
