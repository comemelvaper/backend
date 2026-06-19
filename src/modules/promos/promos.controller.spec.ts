import { Test, TestingModule } from '@nestjs/testing';
import { PromosController } from './promos.controller';
import { PromosService } from './promos.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';

describe('PromosController', () => {
  let controller: PromosController;
  let service: any;

  beforeEach(async () => {
    service = {
      getActivePromos: jest.fn().mockResolvedValue([{ id: '1', title: 'Active' }]),
      getAllPromos: jest.fn().mockResolvedValue([{ id: '1' }, { id: '2' }]),
      createPromo: jest.fn().mockResolvedValue({ id: '3' }),
      updatePromo: jest.fn().mockResolvedValue({ id: '1', title: 'Updated' }),
      deletePromo: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PromosController],
      providers: [{ provide: PromosService, useValue: service }],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(AdminGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<PromosController>(PromosController);
  });

  it('getActivePromos should return active promos', async () => {
    const res = await controller.getActivePromos();
    expect(res).toHaveLength(1);
  });

  it('getAllPromos should return all promos', async () => {
    const res = await controller.getAllPromos();
    expect(res).toHaveLength(2);
  });

  it('createPromo should call service', async () => {
    const res = await controller.createPromo({ title: 'New' } as any);
    expect(res.id).toBe('3');
    expect(res.message).toBeDefined();
  });

  it('updatePromo should call service', async () => {
    const res = await controller.updatePromo('1', { title: 'Updated' } as any);
    expect(res.id).toBe('1');
  });

  it('deletePromo should call service', async () => {
    const res = await controller.deletePromo('1');
    expect(res.message).toBeDefined();
    expect(service.deletePromo).toHaveBeenCalledWith('1');
  });
});
