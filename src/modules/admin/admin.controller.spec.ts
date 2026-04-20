import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { AuthService } from '../auth/auth.service';
import { UploadService } from '../upload/upload.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('AdminController', () => {
  let controller: AdminController;
  let module: TestingModule;

  const mockAdminService = {
    getAllCustomersPaginated: jest.fn(),
    getCustomerHistory: jest.fn(),
    getSiteConfig: jest.fn(),
    updateSiteConfig: jest.fn(),
    uploadImage: jest.fn(),
  };

  const mockAuthService = {
    validateSession: jest.fn(),
  };

  const mockUploadService = {
    uploadClientFile: jest.fn(),
    uploadBudgetFile: jest.fn(),
  };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      controllers: [AdminController],
      providers: [
        {
          provide: AdminService,
          useValue: mockAdminService,
        },
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
        {
          provide: UploadService,
          useValue: mockUploadService,
        },
        { provide: SupabaseService, useValue: { client: null, admin: null } },
        // ImageOptimizationInterceptor (declared via @UseInterceptors on upload handlers)
        // requires ConfigService to read IMAGE_OPTIMIZATION_ENABLED at runtime.
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue('false') },
        },
      ],
    }).compile();

    controller = module.get<AdminController>(AdminController);
  });

  afterEach(async () => {
    await module.close();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
