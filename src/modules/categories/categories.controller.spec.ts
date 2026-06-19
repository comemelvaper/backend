import { Test, TestingModule } from '@nestjs/testing';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';

describe('CategoriesController', () => {
  let controller: CategoriesController;
  let service: any;

  beforeEach(async () => {
    service = {
      findAll: jest.fn().mockResolvedValue([{ id: '1', name: 'Cat 1' }]),
      findOne: jest.fn().mockResolvedValue({ id: '1', name: 'Cat 1' }),
      create: jest.fn().mockResolvedValue({ id: '2', name: 'New' }),
      update: jest.fn().mockResolvedValue({ id: '1', name: 'Updated' }),
      remove: jest.fn().mockResolvedValue(undefined),
      unlinkProducts: jest.fn().mockResolvedValue({ unlinked: 5 }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CategoriesController],
      providers: [{ provide: CategoriesService, useValue: service }],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(AdminGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<CategoriesController>(CategoriesController);
  });

  it('findAll should return all categories', async () => {
    const result = await controller.findAll();
    expect(result).toHaveLength(1);
    expect(service.findAll).toHaveBeenCalled();
  });

  it('findOne should return one category', async () => {
    const result = await controller.findOne('slug-1');
    expect(result.name).toBe('Cat 1');
    expect(service.findOne).toHaveBeenCalledWith('slug-1');
  });

  it('create should call service', async () => {
    const dto = { name: 'New', image_url: 'url' } as any;
    await controller.create(dto);
    expect(service.create).toHaveBeenCalled();
  });

  it('update should call service', async () => {
    await controller.update('1', { name: 'Updated' });
    expect(service.update).toHaveBeenCalledWith('1', { name: 'Updated' });
  });

  it('remove should call service', async () => {
    const res = await controller.remove('slug-1');
    expect(res.message).toBeDefined();
    expect(service.remove).toHaveBeenCalledWith('slug-1');
  });

  it('unlinkProducts should call service', async () => {
    const res = await controller.unlinkProducts('1');
    expect(res.unlinked).toBe(5);
  });
});
