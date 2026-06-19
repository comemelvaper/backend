import { Test, TestingModule } from '@nestjs/testing';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';

describe('ProductsController', () => {
  let controller: ProductsController;
  let service: any;

  beforeEach(async () => {
    service = {
      findAllPaginated: jest
        .fn()
        .mockResolvedValue({ data: [{ id: '1', name: 'P1' }], meta: { total: 1 } }),
      getBestsellers: jest.fn().mockResolvedValue([{ id: '1', name: 'Best' }]),
      findOne: jest.fn().mockResolvedValue({ id: '1', name: 'P1' }),
      findBySlug: jest.fn().mockResolvedValue({ id: '1', name: 'P1' }),
      create: jest.fn().mockResolvedValue({ id: '2', name: 'New' }),
      update: jest.fn().mockResolvedValue({ id: '1', name: 'Updated' }),
      remove: jest.fn().mockResolvedValue(undefined),
      setBestseller: jest.fn().mockResolvedValue({ id: '1', is_bestseller: true }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProductsController],
      providers: [{ provide: ProductsService, useValue: service }],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(AdminGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<ProductsController>(ProductsController);
  });

  it('findAllPaginated should return data and meta', async () => {
    const req = { cookies: {}, headers: {} } as any;
    const result = await controller.findAllPaginated({}, req);
    expect(result.data).toBeDefined();
    expect(result.meta.total).toBe(1);
  });

  it('getBestsellers should call service', async () => {
    const result = await controller.getBestsellers('5');
    expect(result).toHaveLength(1);
    expect(service.getBestsellers).toHaveBeenCalledWith(5);
  });

  it('findOne should return sanitized product', async () => {
    const result = await controller.findOne('1');
    expect(result.id).toBe('1');
  });

  it('findBySlug should return sanitized product', async () => {
    const result = await controller.findBySlug('p1');
    expect(result.id).toBe('1');
  });

  it('create should return created product and message', async () => {
    const res = await controller.create({ name: 'New' } as any);
    expect(res.message).toBeDefined();
    expect(res.id).toBe('2');
  });

  it('update should call service', async () => {
    const res = await controller.update('1', { name: 'Updated' } as any);
    expect(res.id).toBe('1');
  });

  it('setBestseller should update state', async () => {
    const res = await controller.setBestseller('1', true);
    expect(res.message).toContain('marcado');
    expect(service.setBestseller).toHaveBeenCalledWith('1', true);
  });

  it('remove should return success message', async () => {
    const res = await controller.remove('1');
    expect(res.message).toBeDefined();
    expect(service.remove).toHaveBeenCalledWith('1');
  });
});
