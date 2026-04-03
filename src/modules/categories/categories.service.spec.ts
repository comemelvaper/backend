/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Test, TestingModule } from '@nestjs/testing';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { CategoriesService } from './categories.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('CategoriesService', () => {
  let service: CategoriesService;
  let module: TestingModule;

  const mockCreatedCategory = {
    id: '1',
    name: 'Test Category',
    slug: 'test-category',
    created_at: new Date().toISOString(),
  };

  const mockChain = {
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    single: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
  };

  async function setup(): Promise<void> {
    jest.clearAllMocks();
    mockChain.order.mockResolvedValue({
      data: [mockCreatedCategory],
      error: null,
    });
    mockChain.single.mockResolvedValue({
      data: mockCreatedCategory,
      error: null,
    });
    mockChain.maybeSingle.mockResolvedValue({
      data: mockCreatedCategory,
      error: null,
    });
    mockChain.eq.mockReturnThis();
    mockChain.select.mockReturnThis();

    module = await Test.createTestingModule({
      providers: [
        CategoriesService,
        {
          provide: SupabaseService,
          useValue: {
            getClient: () => mockChain,
            getAdminClient: () => mockChain,
          },
        },
        {
          provide: CACHE_MANAGER,
          useValue: {
            get: jest.fn().mockResolvedValue(null),
            set: jest.fn().mockResolvedValue(undefined),
            del: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<CategoriesService>(CategoriesService);
  }

  async function teardown(): Promise<void> {
    await module.close();
  }

  beforeEach(() => setup());
  afterEach(() => teardown());

  it('should be defined', (): void => {
    expect(service).toBeDefined();
  });

  it('should return all categories', async (): Promise<void> => {
    const result = await service.findAll();
    expect(result).toEqual([mockCreatedCategory]);
    expect(mockChain.from).toHaveBeenCalledWith('categories');
  });

  it('should return a category by slug', async (): Promise<void> => {
    const result = await service.findOne('test-category');
    expect(result).toEqual(mockCreatedCategory);
    expect(mockChain.eq).toHaveBeenCalledWith('slug', 'test-category');
  });

  it('should create a category', async (): Promise<void> => {
    mockChain.insert.mockReturnThis();
    mockChain.single.mockResolvedValue({
      data: mockCreatedCategory,
      error: null,
    });
    const result = await service.create('Test Category');
    expect(result).toEqual(mockCreatedCategory);
  });

  it('should delete a category with no products', async (): Promise<void> => {
    // The remove method does 3 chained queries. We need eq to return the chain
    // for the first call (before maybeSingle), then resolve for product count, then resolve for delete.
    let eqCallCount = 0;
    mockChain.eq.mockImplementation(() => {
      eqCallCount++;
      if (eqCallCount === 2) {
        // product count query
        return Promise.resolve({ count: 0 });
      }
      if (eqCallCount === 3) {
        // delete query
        return Promise.resolve({ error: null });
      }
      return mockChain;
    });

    mockChain.maybeSingle.mockResolvedValueOnce({
      data: { id: '1', name: 'Test Category' },
      error: null,
    });

    await service.remove('test-category');
    expect(mockChain.from).toHaveBeenCalledWith('categories');
  });
});
