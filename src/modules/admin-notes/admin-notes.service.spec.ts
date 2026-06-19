import { Test, TestingModule } from '@nestjs/testing';
import { AdminNotesService } from './admin-notes.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { InternalServerErrorException, NotFoundException } from '@nestjs/common';

describe('AdminNotesService', () => {
  let service: AdminNotesService;
  let mockSupabaseClient: any;

  beforeEach(async () => {
    mockSupabaseClient = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: null, error: null }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminNotesService,
        {
          provide: SupabaseService,
          useValue: {
            getAdminClient: jest.fn().mockReturnValue(mockSupabaseClient),
          },
        },
      ],
    }).compile();

    service = module.get<AdminNotesService>(AdminNotesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should return notes successfully', async () => {
      const mockData = [
        { id: '1', title: 'Note 1', content: 'Content 1', created_at: 'now', updated_at: 'now' },
      ];
      mockSupabaseClient.limit.mockResolvedValueOnce({ data: mockData, error: null });

      const result = await service.findAll();
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('1');
    });

    it('should throw InternalServerErrorException if fetch fails', async () => {
      mockSupabaseClient.limit.mockResolvedValueOnce({ data: null, error: { message: 'DB Fail' } });
      await expect(service.findAll()).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('findOne', () => {
    it('should return a note successfully', async () => {
      const mockNote = {
        id: '1',
        title: 'Note 1',
        content: 'Content 1',
        created_at: 'now',
        updated_at: 'now',
      };
      mockSupabaseClient.single.mockResolvedValueOnce({ data: mockNote, error: null });

      const result = await service.findOne('1');
      expect(result.id).toBe('1');
    });

    it('should throw NotFoundException if note not found', async () => {
      mockSupabaseClient.single.mockResolvedValueOnce({ data: null, error: null });
      await expect(service.findOne('1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create a note successfully', async () => {
      const dto = { title: 'New Note', content: 'New Content' };
      const mockNote = { id: '1', ...dto, created_at: 'now', updated_at: 'now' };
      mockSupabaseClient.single.mockResolvedValueOnce({ data: mockNote, error: null });

      const result = await service.create(dto);
      expect(result.title).toBe(dto.title);
    });

    it('should throw InternalServerErrorException if creation fails', async () => {
      mockSupabaseClient.single.mockResolvedValueOnce({
        data: null,
        error: { message: 'Create Fail' },
      });
      await expect(service.create({ title: 'T', content: 'C' })).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('update', () => {
    it('should update a note successfully', async () => {
      const dto = { title: 'Updated Title' };
      const mockNote = {
        id: '1',
        title: 'Updated Title',
        content: 'Old Content',
        created_at: 'now',
        updated_at: 'now',
      };
      mockSupabaseClient.single.mockResolvedValueOnce({ data: mockNote, error: null });

      const result = await service.update('1', dto);
      expect(result.title).toBe(dto.title);
    });

    it('should return current note if payload is empty', async () => {
      const mockNote = {
        id: '1',
        title: 'Title',
        content: 'Content',
        created_at: 'now',
        updated_at: 'now',
      };
      mockSupabaseClient.single.mockResolvedValueOnce({ data: mockNote, error: null });

      const result = await service.update('1', {});
      expect(result.id).toBe('1');
      expect(mockSupabaseClient.update).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException if update fails', async () => {
      mockSupabaseClient.single.mockResolvedValueOnce({
        data: null,
        error: { message: 'Update Fail' },
      });
      await expect(service.update('1', { title: 'T' })).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('should remove a note successfully', async () => {
      mockSupabaseClient.eq.mockResolvedValueOnce({ error: null });
      await service.remove('1');
      expect(mockSupabaseClient.delete).toHaveBeenCalled();
    });

    it('should throw InternalServerErrorException if delete fails', async () => {
      mockSupabaseClient.eq.mockResolvedValueOnce({ error: { message: 'Delete Fail' } });
      await expect(service.remove('1')).rejects.toThrow(InternalServerErrorException);
    });
  });
});
