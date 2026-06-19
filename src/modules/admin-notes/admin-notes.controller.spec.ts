import { Test, TestingModule } from '@nestjs/testing';
import { AdminNotesController } from './admin-notes.controller';
import { AdminNotesService, AdminNoteResponse } from './admin-notes.service';
import { CreateAdminNoteDto } from './dto/create-admin-note.dto';
import { UpdateAdminNoteDto } from './dto/update-admin-note.dto';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { NoCacheCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { AuditInterceptor } from '../../common/interceptors/audit.interceptor';

describe('AdminNotesController', () => {
  let controller: AdminNotesController;
  let service: AdminNotesService;

  const mockAdminNotesService = {
    findAll: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  };

  const mockGuard = {
    canActivate: jest.fn().mockReturnValue(true),
  };

  const mockInterceptor = {
    intercept: jest.fn().mockImplementation((context, next) => next.handle()),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AdminNotesController],
      providers: [
        {
          provide: AdminNotesService,
          useValue: mockAdminNotesService,
        },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideGuard(AdminGuard)
      .useValue(mockGuard)
      .overrideInterceptor(NoCacheCacheControlInterceptor)
      .useValue(mockInterceptor)
      .overrideInterceptor(AuditInterceptor)
      .useValue(mockInterceptor)
      .compile();

    controller = module.get<AdminNotesController>(AdminNotesController);
    service = module.get<AdminNotesService>(AdminNotesService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('should call service.findAll', async () => {
      mockAdminNotesService.findAll.mockResolvedValue([]);
      await controller.findAll();
      expect(service.findAll).toHaveBeenCalled();
    });
  });

  describe('findOne', () => {
    it('should call service.findOne', async () => {
      const id = '1';
      mockAdminNotesService.findOne.mockResolvedValue({ id } as AdminNoteResponse);
      await controller.findOne(id);
      expect(service.findOne).toHaveBeenCalledWith(id);
    });
  });

  describe('create', () => {
    it('should call service.create', async () => {
      const dto: CreateAdminNoteDto = { title: 'Test', content: 'Content' };
      mockAdminNotesService.create.mockResolvedValue({ id: '1', ...dto } as AdminNoteResponse);
      await controller.create(dto);
      expect(service.create).toHaveBeenCalledWith(dto);
    });
  });

  describe('update', () => {
    it('should call service.update', async () => {
      const id = '1';
      const dto: UpdateAdminNoteDto = { title: 'Updated' };
      mockAdminNotesService.update.mockResolvedValue({ id, title: 'Updated' } as AdminNoteResponse);
      await controller.update(id, dto);
      expect(service.update).toHaveBeenCalledWith(id, dto);
    });
  });

  describe('remove', () => {
    it('should call service.remove', async () => {
      const id = '1';
      mockAdminNotesService.remove.mockResolvedValue(undefined);
      await controller.remove(id);
      expect(service.remove).toHaveBeenCalledWith(id);
    });
  });
});
