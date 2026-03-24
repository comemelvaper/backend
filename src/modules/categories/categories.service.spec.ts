import { Test, TestingModule } from '@nestjs/testing';
import { CategoriesService } from './categories.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('CategoriesService', () => {
  let service: CategoriesService;
  let module: TestingModule;

  const mockCreatedCategory = {
    id: '1',
    name: 'Anillos',
    slug: 'anillos',
    description: 'Categoría de anillos artesanales',
    image_url: 'https://example.com/image.jpg',
    background_image_url: 'https://example.com/bg.jpg',
    created_at: '2024-01-01T00:00:00Z',
  };

  const mockChain = {
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue({ data: mockCreatedCategory, error: null }),
  };

  // Make order resolve for findAll
  mockChain.order.mockResolvedValue({ data: [mockCreatedCategory], error: null });

  beforeEach(async () => {
    // Reset mocks before each test
    jest.clearAllMocks();
    mockChain.order.mockResolvedValue({ data: [mockCreatedCategory], error: null });
    mockChain.single.mockResolvedValue({ data: mockCreatedCategory, error: null });

    module = await Test.createTestingModule({
      providers: [
        CategoriesService,
        {
          provide: SupabaseService,
          useValue: { getClient: () => mockChain },
        },
      ],
    }).compile();

    service = module.get<CategoriesService>(CategoriesService);
  });

  afterEach(async () => {
    await module.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create()', () => {
    it('should persist description and image_url when provided', async () => {
      const result = await service.create(
        'Anillos',
        'https://example.com/bg.jpg',
        'Categoría de anillos artesanales',
        'https://example.com/image.jpg',
      );

      expect(mockChain.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Anillos',
          slug: 'anillos',
          description: 'Categoría de anillos artesanales',
          image_url: 'https://example.com/image.jpg',
          background_image_url: 'https://example.com/bg.jpg',
        })
      );
      expect(result.description).toBe('Categoría de anillos artesanales');
      expect(result.image_url).toBe('https://example.com/image.jpg');
    });

    it('should work without optional description and image_url', async () => {
      const minimalCategory = { ...mockCreatedCategory, description: undefined, image_url: undefined };
      mockChain.single.mockResolvedValueOnce({ data: minimalCategory, error: null });

      const result = await service.create('Collares', 'https://example.com/bg.jpg');

      expect(mockChain.insert).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Collares', slug: 'collares' })
      );
      expect(result).toBeDefined();
    });

    it('should not use select(*) — uses explicit column list', async () => {
      await service.findAll();

      // The select call should NOT be called with '*'
      const selectCallArg = mockChain.select.mock.calls[0]?.[0];
      expect(selectCallArg).not.toBe('*');
      expect(selectCallArg).toContain('id');
      expect(selectCallArg).toContain('name');
      expect(selectCallArg).toContain('description');
      expect(selectCallArg).toContain('image_url');
    });
  });

  describe('update()', () => {
    it('should persist description and image_url when updating', async () => {
      await service.update('cat-1', {
        name: 'Anillos Editados',
        description: 'Nueva descripción',
        image_url: 'https://new-image.jpg',
      });

      expect(mockChain.update).toHaveBeenCalledWith(
        expect.objectContaining({
          description: 'Nueva descripción',
          image_url: 'https://new-image.jpg',
        })
      );
    });
  });
});
