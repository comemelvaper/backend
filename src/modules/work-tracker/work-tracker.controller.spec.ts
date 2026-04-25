import { Test, TestingModule } from '@nestjs/testing';
import { WorkTrackerController } from './work-tracker.controller';
import { WorkTrackerService } from './work-tracker.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';

describe('WorkTrackerController', () => {
  let controller: WorkTrackerController;
  let service: WorkTrackerService;

  const mockWorkTrackerService = {
    findAll: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    addItem: jest.fn(),
    updateItem: jest.fn(),
    removeItem: jest.fn(),
  };

  const mockGuard = {
    canActivate: jest.fn().mockReturnValue(true),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [WorkTrackerController],
      providers: [
        {
          provide: WorkTrackerService,
          useValue: mockWorkTrackerService,
        },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideGuard(AdminGuard)
      .useValue(mockGuard)
      .compile();

    controller = module.get<WorkTrackerController>(WorkTrackerController);
    service = module.get<WorkTrackerService>(WorkTrackerService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('should call service.findAll with parsed parameters', async () => {
      mockWorkTrackerService.findAll.mockResolvedValue({ items: [], total: 0 });
      await controller.findAll('1', '10', 'test', 'true');
      expect(service.findAll).toHaveBeenCalledWith(1, 10, 'test', true);
    });

    it('should use default values if parameters are missing', async () => {
      mockWorkTrackerService.findAll.mockResolvedValue({ items: [], total: 0 });
      await controller.findAll();
      expect(service.findAll).toHaveBeenCalledWith(1, 20, undefined, undefined);
    });
  });

  describe('create', () => {
    it('should call service.create', async () => {
      const dto = { title: 'Test Entry' } as any;
      mockWorkTrackerService.create.mockResolvedValue({ id: '123', ...dto });
      const result = await controller.create(dto);
      expect(service.create).toHaveBeenCalledWith(dto);
      expect(result.message).toBeDefined();
    });
  });

  describe('addItem', () => {
    it('should call service.addItem', async () => {
      const id = 'uuid-1';
      const itemDto = { product_id: 'prod-1' } as any;
      mockWorkTrackerService.addItem.mockResolvedValue({ id: 'item-1' });
      const result = await controller.addItem(id, itemDto);
      expect(service.addItem).toHaveBeenCalledWith(id, itemDto);
      expect(result.message).toBeDefined();
    });
  });
});
