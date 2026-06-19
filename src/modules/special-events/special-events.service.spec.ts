import { Test, TestingModule } from '@nestjs/testing';
import { SpecialEventsService } from './special-events.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { InternalServerErrorException } from '@nestjs/common';

describe('SpecialEventsService', () => {
  let service: SpecialEventsService;
  let supabaseService: any;

  beforeEach(async () => {
    supabaseService = {
      getAdminClient: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [SpecialEventsService, { provide: SupabaseService, useValue: supabaseService }],
    }).compile();

    service = module.get<SpecialEventsService>(SpecialEventsService);
  });

  const setupSupabaseMock = (data: any, error: any = null) => {
    const chain = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      single: jest.fn().mockReturnThis(),
      then: (resolve: any) => resolve({ data, error }),
    };
    supabaseService.getAdminClient.mockReturnValue(chain);
    return chain;
  };

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getAll', () => {
    it('should return events', async () => {
      setupSupabaseMock([{ id: '1', title: 'Event' }]);
      const result = await service.getAll();
      expect(result).toHaveLength(1);
    });
  });

  describe('getAllActive', () => {
    it('should return active events', async () => {
      setupSupabaseMock([{ id: '1', active: true }]);
      const result = await service.getAllActive();
      expect(result).toHaveLength(1);
    });

    it('should throw on error', async () => {
      setupSupabaseMock(null, { message: 'Error' });
      await expect(service.getAllActive()).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('create', () => {
    it('should create an event', async () => {
      setupSupabaseMock({ id: '1' });
      const result = await service.create({ title: 'New' } as any);
      expect(result.id).toBe('1');
    });

    it('should throw on error', async () => {
      setupSupabaseMock(null, { message: 'Error' });
      await expect(service.create({ title: 'New' } as any)).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('update', () => {
    it('should update an event', async () => {
      setupSupabaseMock({ id: '1', title: 'Updated' });
      const result = await service.update('1', { title: 'Updated' });
      expect(result.title).toBe('Updated');
    });

    it('should throw NotFoundException on PGRST116', async () => {
      setupSupabaseMock(null, { code: 'PGRST116' });
      await expect(service.update('1', {})).rejects.toThrow('Evento especial no encontrado');
    });

    it('should throw InternalServerErrorException on other errors', async () => {
      setupSupabaseMock(null, { code: 'OTHER' });
      await expect(service.update('1', {})).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('delete', () => {
    it('should delete an event', async () => {
      const chain = setupSupabaseMock(null);
      await service.delete('1');
      expect(chain.delete).toHaveBeenCalled();
    });

    it('should throw on error', async () => {
      setupSupabaseMock(null, { message: 'Error' });
      await expect(service.delete('1')).rejects.toThrow(InternalServerErrorException);
    });
  });
});
