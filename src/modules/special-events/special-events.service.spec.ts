import { Test, TestingModule } from '@nestjs/testing';
import { SpecialEventsService } from './special-events.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { InternalServerErrorException, NotFoundException } from '@nestjs/common';

describe('SpecialEventsService', () => {
  let service: SpecialEventsService;
  let supabaseService: SupabaseService;

  const mockDbEvent = {
    id: 'event-1',
    event_type: 'boda',
    title: 'Wedding Event',
    active: true,
    created_at: new Date().toISOString(),
  };

  const mockSupabaseClient = {
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    single: jest.fn(),
  };

  const mockSupabaseService = {
    getAdminClient: jest.fn().mockReturnValue(mockSupabaseClient),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SpecialEventsService,
        {
          provide: SupabaseService,
          useValue: mockSupabaseService,
        },
      ],
    }).compile();

    service = module.get<SpecialEventsService>(SpecialEventsService);
    supabaseService = module.get<SupabaseService>(SupabaseService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getAllActive', () => {
    it('should return active events', async () => {
      mockSupabaseClient.select.mockReturnThis();
      mockSupabaseClient.eq.mockReturnThis();
      mockSupabaseClient.order.mockReturnThis();
      mockSupabaseClient.limit.mockResolvedValue({ data: [mockDbEvent], error: null });

      const result = await service.getAllActive();

      expect(mockSupabaseClient.from).toHaveBeenCalledWith('special_events');
      expect(mockSupabaseClient.eq).toHaveBeenCalledWith('active', true);
      expect(result).toEqual([mockDbEvent]);
    });

    it('should throw InternalServerErrorException on error', async () => {
      mockSupabaseClient.limit.mockResolvedValue({ data: null, error: { message: 'Query fail' } });
      await expect(service.getAllActive()).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('getAll', () => {
    it('should return all events', async () => {
      mockSupabaseClient.limit.mockResolvedValue({ data: [mockDbEvent], error: null });
      const result = await service.getAll();
      expect(result).toEqual([mockDbEvent]);
    });
  });

  describe('create', () => {
    it('should create an event', async () => {
      const dto = { title: 'New', event_type: 'boda' } as any;
      mockSupabaseClient.single.mockResolvedValue({
        data: { ...mockDbEvent, ...dto },
        error: null,
      });

      const result = await service.create(dto);

      expect(mockSupabaseClient.insert).toHaveBeenCalled();
      expect(result.title).toBe('New');
    });

    it('should throw on error', async () => {
      mockSupabaseClient.single.mockResolvedValue({
        data: null,
        error: { message: 'Insert fail' },
      });
      await expect(service.create({} as any)).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('update', () => {
    it('should update an event', async () => {
      const dto = { title: 'Updated' };
      mockSupabaseClient.single.mockResolvedValue({
        data: { ...mockDbEvent, ...dto },
        error: null,
      });

      const result = await service.update('event-1', dto);

      expect(mockSupabaseClient.update).toHaveBeenCalledWith(dto);
      expect(result.title).toBe('Updated');
    });

    it('should throw NotFoundException on PGRST116', async () => {
      mockSupabaseClient.single.mockResolvedValue({
        data: null,
        error: { code: 'PGRST116', message: 'Not found' },
      });
      await expect(service.update('1', {})).rejects.toThrow(NotFoundException);
    });

    it('should throw InternalServerErrorException on other errors', async () => {
      mockSupabaseClient.single.mockResolvedValue({
        data: null,
        error: { code: 'OTHER', message: 'Error' },
      });
      await expect(service.update('1', {})).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('delete', () => {
    it('should delete an event', async () => {
      mockSupabaseClient.eq.mockResolvedValue({ error: null });
      await service.delete('event-1');
      expect(mockSupabaseClient.delete).toHaveBeenCalled();
    });

    it('should throw on error', async () => {
      mockSupabaseClient.eq.mockResolvedValue({ error: { message: 'Delete fail' } });
      await expect(service.delete('1')).rejects.toThrow(InternalServerErrorException);
    });
  });
});
