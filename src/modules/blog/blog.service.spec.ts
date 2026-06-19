import { Test, TestingModule } from '@nestjs/testing';
import {
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { BlogService } from './blog.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('BlogService', () => {
  let service: BlogService;
  let supabaseService: SupabaseService;

  const createMockChain = () => {
    const chain: any = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      single: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockReturnThis(),
      then: jest.fn().mockImplementation((cb) => cb({ data: [], error: null, count: 0 })),
    };
    return chain;
  };

  let activeChain: any;

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    activeChain = createMockChain();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BlogService,
        {
          provide: SupabaseService,
          useValue: { getAdminClient: jest.fn().mockReturnValue(activeChain) },
        },
      ],
    }).compile();

    service = module.get<BlogService>(BlogService);
    supabaseService = module.get<SupabaseService>(SupabaseService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findPublished()', () => {
    it('should return paginated published posts and use cache', async () => {
      const mockPosts = [{ id: '1', title: 'Post 1' }];
      // 1. Count call
      activeChain.then.mockImplementationOnce((cb: any) => cb({ count: 1, error: null }));
      // 2. Data call
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: mockPosts, error: null }));

      const res1 = await service.findPublished({ page: 1, limit: 10 });
      expect(res1.data).toEqual(mockPosts);
      expect(res1.meta.total).toBe(1);

      // Cache hit
      const res2 = await service.findPublished({ page: 1, limit: 10 });
      expect(res2).toEqual(res1);
      expect(activeChain.from).toHaveBeenCalledTimes(2); // Count + Data from first call only
    });
  });

  describe('findBySlug()', () => {
    it('should return post by slug', async () => {
      const mockPost = { id: '1', slug: 'test' };
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: mockPost, error: null }));

      const res = await service.findBySlug('test');
      expect(res.slug).toBe('test');
    });

    it('should throw NotFoundException if post missing', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ data: null, error: null }));
      await expect(service.findBySlug('missing')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create()', () => {
    it('should generate slug if missing', async () => {
      const dto = { title: 'New Post', content: 'Content' };
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { ...dto, slug: 'new-post' }, error: null }),
      );

      const res = await service.create(dto, 'author-1');
      expect(res.slug).toBe('new-post');
    });

    it('should throw BadRequestException on duplicate slug', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: { code: '23505' } }));
      await expect(service.create({ title: 'T', content: 'C' }, 'A')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('update()', () => {
    it('should set published_at when publishing for the first time', async () => {
      // 1. Check existing
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { published_at: null }, error: null }),
      );
      // 2. Perform update
      activeChain.then.mockImplementationOnce((cb: any) =>
        cb({ data: { id: '1', published: true }, error: null }),
      );

      await service.update('1', { published: true });
      expect(activeChain.update).toHaveBeenCalledWith(
        expect.objectContaining({
          published_at: expect.any(String),
        }),
      );
    });
  });

  describe('remove()', () => {
    it('should delete post', async () => {
      activeChain.then.mockImplementationOnce((cb: any) => cb({ error: null }));
      await service.remove('1');
      expect(activeChain.delete).toHaveBeenCalled();
    });
  });
});
