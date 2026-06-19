import { Test, TestingModule } from '@nestjs/testing';
import { BlogController } from './blog.controller';
import { BlogService } from './blog.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { AuthService } from '../auth/auth.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('BlogController', () => {
  let controller: BlogController;
  let service: BlogService;

  const mockBlogService = {
    findPublished: jest.fn().mockResolvedValue({ data: [], meta: { total: 0 } }),
    findAll: jest.fn().mockResolvedValue({ data: [], meta: { total: 0 } }),
    findBySlug: jest.fn().mockResolvedValue({ id: '1', title: 'Post' }),
    create: jest.fn().mockResolvedValue({ id: '1', title: 'New' }),
    update: jest.fn().mockResolvedValue({ id: '1', title: 'Updated' }),
    remove: jest.fn().mockResolvedValue({ success: true }),
  };

  const mockGuard = {
    canActivate: jest.fn(() => true),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [BlogController],
      providers: [
        { provide: BlogService, useValue: mockBlogService },
        { provide: AuthService, useValue: {} },
        { provide: SupabaseService, useValue: {} },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideGuard(AdminGuard)
      .useValue(mockGuard)
      .compile();

    controller = module.get<BlogController>(BlogController);
    service = module.get<BlogService>(BlogService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('findPublished should call service.findPublished', async () => {
    await controller.findPublished({ page: 1, limit: 10 });
    expect(service.findPublished).toHaveBeenCalled();
  });

  it('findBySlug should call service.findBySlug', async () => {
    await controller.findBySlug('post-slug');
    expect(service.findBySlug).toHaveBeenCalledWith('post-slug');
  });

  it('create should call service.create with user id', async () => {
    const dto = { title: 'New' } as any;
    await controller.create(dto, { user: { id: 'u1' } });
    expect(service.create).toHaveBeenCalledWith(dto, 'u1');
  });
});
