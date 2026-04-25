import { Test, TestingModule } from '@nestjs/testing';
import { SpecialEventsController } from './special-events.controller';
import { SpecialEventsService } from './special-events.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { NoCacheCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { ExecutionContext } from '@nestjs/common';

describe('SpecialEventsController', () => {
  let controller: SpecialEventsController;
  let service: SpecialEventsService;

  const mockEvent = {
    id: 'event-1',
    name: 'Mother Day',
    is_active: true,
    created_at: new Date().toISOString(),
  };

  const mockSpecialEventsService = {
    getAllActive: jest.fn(),
    getAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };

  const mockGuard = {
    canActivate: (context: ExecutionContext) => true,
  };

  const mockInterceptor = {
    intercept: (context: ExecutionContext, next: any) => next.handle(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SpecialEventsController],
      providers: [
        {
          provide: SpecialEventsService,
          useValue: mockSpecialEventsService,
        },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideGuard(AdminGuard)
      .useValue(mockGuard)
      .overrideInterceptor(NoCacheCacheControlInterceptor)
      .useValue(mockInterceptor)
      .compile();

    controller = module.get<SpecialEventsController>(SpecialEventsController);
    service = module.get<SpecialEventsService>(SpecialEventsService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAllActive', () => {
    it('should return active events', async () => {
      mockSpecialEventsService.getAllActive.mockResolvedValue([mockEvent]);
      const result = await controller.findAllActive();
      expect(service.getAllActive).toHaveBeenCalled();
      expect(result).toEqual([mockEvent]);
    });
  });

  describe('findAll', () => {
    it('should return all events (admin)', async () => {
      mockSpecialEventsService.getAll.mockResolvedValue([mockEvent]);
      const result = await controller.findAll();
      expect(service.getAll).toHaveBeenCalled();
      expect(result).toEqual([mockEvent]);
    });
  });

  describe('create', () => {
    it('should create an event', async () => {
      const dto = { name: 'New Event' } as any;
      mockSpecialEventsService.create.mockResolvedValue({ ...mockEvent, ...dto });
      const result = await controller.create(dto);
      expect(service.create).toHaveBeenCalledWith(dto);
      expect(result.message).toBe('Evento creado correctamente');
    });
  });

  describe('update', () => {
    it('should update an event', async () => {
      const dto = { name: 'Updated' } as any;
      mockSpecialEventsService.update.mockResolvedValue({ ...mockEvent, ...dto });
      const result = await controller.update('event-1', dto);
      expect(service.update).toHaveBeenCalledWith('event-1', dto);
      expect(result.message).toBe('Evento actualizado');
    });
  });

  describe('remove', () => {
    it('should delete an event', async () => {
      mockSpecialEventsService.delete.mockResolvedValue(undefined);
      const result = await controller.remove('event-1');
      expect(service.delete).toHaveBeenCalledWith('event-1');
      expect(result.message).toBe('Evento eliminado');
    });
  });
});
