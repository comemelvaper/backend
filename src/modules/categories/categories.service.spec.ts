import { Test, TestingModule } from '@nestjs/testing';
import { InternalServerErrorException, NotFoundException, ConflictException } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { CategoriesService } from './categories.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { createSupabaseMock } from '../../../test/utils/supabase-mock.builder';

describe('CategoriesService', () => {
  let service: CategoriesService;
  let mockSupabaseClient: any;
  let cacheManager: any;

  beforeEach(async () => {
    mockSupabaseClient = createSupabaseMock();

    cacheManager = {
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CategoriesService,
        {
          provide: SupabaseService,
          useValue: { getAdminClient: jest.fn().mockReturnValue(mockSupabaseClient) },
        },
        { provide: CACHE_MANAGER, useValue: cacheManager },
      ],
    }).compile();

    service = module.get<CategoriesService>(CategoriesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should return categories from cache', async () => {
      const mockCats = [{ id: '1', name: 'Cat 1' }];
      cacheManager.get.mockResolvedValue(mockCats);
      const res = await service.findAll();
      expect(res).toEqual(mockCats);
    });

    it('should fetch from DB if cache empty', async () => {
      const mockCats = [{ id: '1', name: 'Cat 1' }];
      cacheManager.get.mockResolvedValue(null);
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ data: mockCats, error: null }),
      );
      const res = await service.findAll();
      expect(res).toEqual(mockCats);
      expect(cacheManager.set).toHaveBeenCalled();
    });

    it('should throw InternalServerErrorException if DB fails', async () => {
      cacheManager.get.mockResolvedValue(null);
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ data: null, error: { message: 'Fail' } }),
      );
      await expect(service.findAll()).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('findOne', () => {
    it('should find by id if UUID', async () => {
      const uuid = '550e8400-e29b-41d4-a716-446655440000';
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ data: { id: uuid }, error: null }),
      );
      await service.findOne(uuid);
      expect(mockSupabaseClient.eq).toHaveBeenCalledWith('id', uuid);
    });

    it('should throw NotFoundException if not found', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ data: null, error: null }),
      );
      await expect(service.findOne('slug')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create successfully', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ data: { id: '1' }, error: null }),
      );
      await service.create('Name');
      expect(mockSupabaseClient.insert).toHaveBeenCalled();
      expect(cacheManager.del).toHaveBeenCalled();
    });

    it('should throw ConflictException if duplicate name', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ error: { code: '23505' } }),
      );
      await expect(service.create('Dup')).rejects.toThrow(ConflictException);
    });
  });

  describe('update', () => {
    it('should update successfully', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: { id: '1' },
            error: null,
          }),
        )
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: { id: '1' },
            error: null,
          }),
        );
      await service.update('1', { name: 'New Name' });
      expect(mockSupabaseClient.update).toHaveBeenCalled();
      expect(cacheManager.del).toHaveBeenCalled();
    });

    it('should throw NotFoundException if not found', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ data: null, error: null }),
      );
      await expect(service.update('1', { name: 'T' })).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('should remove successfully if no products', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: { id: '1', name: 'Cat' },
            error: null,
          }),
        ) // maybeSingle find category
        .mockImplementationOnce((resolve: any) => resolve({ count: 0, error: null })) // select product count
        .mockImplementationOnce((resolve: any) => resolve({ error: null })); // delete

      await service.remove('slug');
      expect(mockSupabaseClient.delete).toHaveBeenCalled();
    });

    it('should throw ConflictException if has products', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: { id: '1', name: 'Cat' },
            error: null,
          }),
        ) // maybeSingle find category
        .mockImplementationOnce((resolve: any) => resolve({ count: 5, error: null })); // select product count

      await expect(service.remove('slug')).rejects.toThrow(ConflictException);
    });

    it('should throw ConflictException if foreign key constraint fails', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: { id: '1', name: 'Cat' },
            error: null,
          }),
        ) // maybeSingle find category
        .mockImplementationOnce((resolve: any) => resolve({ count: 0, error: null })) // select product count
        .mockImplementationOnce((resolve: any) => resolve({ error: { code: '23503' } })); // delete fails

      await expect(service.remove('slug')).rejects.toThrow(ConflictException);
    });
  });

  describe('unlinkProducts', () => {
    it('should unlink products successfully', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: { id: '1', slug: 'cat-slug' },
            error: null,
          }),
        ) // maybeSingle category
        .mockImplementationOnce((resolve: any) => resolve({ count: 10, error: null })) // select count
        .mockImplementationOnce((resolve: any) => resolve({ error: null })); // update

      const result = await service.unlinkProducts('1');
      expect(result.unlinked).toBe(10);
    });

    it('should return 0 if no products to unlink', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: { id: '1', slug: 'cat-slug' },
            error: null,
          }),
        ) // maybeSingle category
        .mockImplementationOnce((resolve: any) => resolve({ count: 0, error: null })); // select count

      const result = await service.unlinkProducts('1');
      expect(result.unlinked).toBe(0);
    });

    it('should throw NotFoundException if category not found', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ data: null, error: null }),
      );
      await expect(service.unlinkProducts('1')).rejects.toThrow(NotFoundException);
    });

    it('should throw InternalServerErrorException if unlink fails', async () => {
      mockSupabaseClient.then
        .mockImplementationOnce((resolve: any) =>
          resolve({
            data: { id: '1', slug: 'cat-slug' },
            error: null,
          }),
        ) // maybeSingle
        .mockImplementationOnce((resolve: any) => resolve({ count: 10, error: null })) // select count
        .mockImplementationOnce((resolve: any) => resolve({ error: { message: 'Fail' } })); // update fails

      await expect(service.unlinkProducts('1')).rejects.toThrow(InternalServerErrorException);
    });
  });
});
