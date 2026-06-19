import { Test, TestingModule } from '@nestjs/testing';
import { PortfolioService } from './portfolio.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

describe('PortfolioService', () => {
  let service: PortfolioService;
  let supabaseService: any;
  let eventEmitter: EventEmitter2;

  const mockPortfolioItem = {
    id: '1',
    title: 'Item 1',
    image_url: 'http://marta.com/1.jpg',
    published: true,
    display_order: 1,
  };

  const mockClient: any = {
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    range: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    or: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    single: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn().mockReturnThis(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    // Ensure all methods return 'this' by default
    Object.values(mockClient).forEach((mockFunc: any) => {
      if (mockFunc.mockReturnThis) mockFunc.mockReturnThis();
    });

    supabaseService = {
      getAdminClient: jest.fn().mockReturnValue(mockClient),
    };
    eventEmitter = {
      emit: jest.fn(),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PortfolioService,
        { provide: SupabaseService, useValue: supabaseService },
        { provide: EventEmitter2, useValue: eventEmitter },
      ],
    }).compile();

    service = module.get<PortfolioService>(PortfolioService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findPublished()', () => {
    it('should return published items and cache them', async () => {
      mockClient.limit.mockResolvedValue({ data: [mockPortfolioItem], error: null });

      const res = await service.findPublished();
      expect(res).toEqual([mockPortfolioItem]);

      // Test cache
      const res2 = await service.findPublished();
      expect(res2).toEqual([mockPortfolioItem]);
      expect(mockClient.from).toHaveBeenCalledTimes(1);
    });

    it('should throw InternalServerErrorException on DB error', async () => {
      mockClient.limit.mockResolvedValue({ data: null, error: { message: 'DB Error' } });
      await expect(service.findPublished()).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('findAll()', () => {
    it('should return paginated items', async () => {
      // First call to select (for count)
      mockClient.select.mockResolvedValueOnce({ count: 1, error: null });
      // Second call to select (returns this) then range (resolved)
      mockClient.range.mockResolvedValueOnce({ data: [mockPortfolioItem], error: null });

      const res = await service.findAll({ page: 1, limit: 10 });
      expect(res.data).toEqual([mockPortfolioItem]);
      expect(res.meta.total).toBe(1);
    });

    it('should throw InternalServerErrorException on DB error', async () => {
      mockClient.range.mockResolvedValue({ data: null, error: { message: 'Error' } });
      await expect(service.findAll({})).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('create()', () => {
    it('should create a new portfolio item', async () => {
      // Duplicate check
      mockClient.limit.mockResolvedValueOnce({ data: [], error: null });
      // Insert result
      mockClient.single.mockResolvedValueOnce({ data: mockPortfolioItem, error: null });

      const res = await service.create({ title: 'New', image_url: 'url' });
      expect(res).toEqual(mockPortfolioItem);
      expect(eventEmitter.emit).toHaveBeenCalledWith('portfolio.mutated', expect.anything());
    });

    it('should throw BadRequestException if title or image_url missing', async () => {
      await expect(service.create({ title: '' })).rejects.toThrow(BadRequestException);
      await expect(service.create({ title: 'T', image_url: '' })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException if duplicate found', async () => {
      mockClient.limit.mockResolvedValueOnce({ data: [{ id: '99' }], error: null });
      await expect(service.create({ title: 'T', image_url: 'U' })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw InternalServerErrorException on insert error', async () => {
      mockClient.limit.mockResolvedValueOnce({ data: [], error: null });
      mockClient.single.mockResolvedValueOnce({ data: null, error: { message: 'Insert Error' } });
      await expect(service.create({ title: 'T', image_url: 'U' })).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('update()', () => {
    it('should update an existing item', async () => {
      mockClient.maybeSingle.mockResolvedValue({ data: mockPortfolioItem, error: null });

      const res = await service.update('1', { title: 'Updated' });
      expect(res).toEqual(mockPortfolioItem);
    });

    it('should throw NotFoundException if item does not exist', async () => {
      mockClient.maybeSingle.mockResolvedValue({ data: null, error: null });
      await expect(service.update('1', {})).rejects.toThrow(NotFoundException);
    });

    it('should throw InternalServerErrorException on DB error', async () => {
      mockClient.maybeSingle.mockResolvedValue({ data: null, error: { message: 'Error' } });
      await expect(service.update('1', {})).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('remove()', () => {
    it('should delete an item', async () => {
      mockClient.eq.mockResolvedValue({ error: null });
      await service.remove('1');
      expect(mockClient.delete).toHaveBeenCalled();
      expect(eventEmitter.emit).toHaveBeenCalledWith('portfolio.mutated', {
        action: 'delete',
        id: '1',
      });
    });

    it('should throw InternalServerErrorException on error', async () => {
      mockClient.eq.mockResolvedValue({ error: { message: 'Error' } });
      await expect(service.remove('1')).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('saveSyncedItems()', () => {
    const syncItems = [
      {
        title: 'T1',
        description: 'D1',
        image_url: 'http://cdn.com/1.jpg',
        source: 'instagram' as const,
      },
      {
        title: 'T2',
        description: 'D2',
        image_url: 'http://cdn.com/2.jpg',
        source: 'instagram' as const,
      },
    ];

    it('should return 0 if items array is empty', async () => {
      const res = await service.saveSyncedItems([]);
      expect(res).toBe(0);
    });

    it('should return 0 if all items are guarded out', async () => {
      const items = [{ ...syncItems[0], image_url: 'http://cdninstagram.com/1.jpg' }];
      const res = await service.saveSyncedItems(items, false);
      expect(res).toBe(0);
    });

    it('should save new items and skip existing ones', async () => {
      // Mock deduplication check
      mockClient.in.mockResolvedValueOnce({
        data: [{ image_url: syncItems[0].image_url }],
        error: null,
      });
      // Mock insert call
      mockClient.insert.mockResolvedValue({ error: null });

      const res = await service.saveSyncedItems(syncItems, true);
      expect(res).toBe(1); // 1 exists, 1 new
    });

    it('should handle insert errors gracefully', async () => {
      mockClient.in.mockResolvedValueOnce({ data: [], error: null });
      mockClient.insert.mockResolvedValue({ error: { message: 'Error' } });
      const res = await service.saveSyncedItems(syncItems, true);
      expect(res).toBe(0);
    });
  });
});
