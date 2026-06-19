import { Test, TestingModule } from '@nestjs/testing';
import { ProfilesController } from './profiles.controller';
import { ProfilesService } from './profiles.service';
import { SupabaseAuthGuard } from '../auth/guards/auth.guard';
import { Request } from 'express';

describe('ProfilesController', () => {
  let controller: ProfilesController;
  let service: ProfilesService;

  const mockUser = { id: 'u1', email: 'test@test.com' };
  const mockReq = { user: mockUser } as unknown as Request;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProfilesController],
      providers: [
        {
          provide: ProfilesService,
          useValue: {
            getProfile: jest.fn().mockResolvedValue({ id: 'u1', full_name: 'Test' }),
            updateProfile: jest.fn().mockResolvedValue({ id: 'u1', full_name: 'Updated' }),
            getProposals: jest.fn().mockResolvedValue([]),
            updateDesignPreferences: jest.fn().mockResolvedValue({}),
            createProposal: jest.fn().mockResolvedValue({ id: 'p1' }),
          },
        },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<ProfilesController>(ProfilesController);
    service = module.get<ProfilesService>(ProfilesService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should get profile', async () => {
    const result = await controller.getMyProfile(mockReq);
    expect(service.getProfile).toHaveBeenCalledWith('u1');
    expect(result).toEqual({ id: 'u1', full_name: 'Test' });
  });

  it('should update profile', async () => {
    const dto = { full_name: 'Updated' };
    const result = await controller.updateMyProfile(mockReq, dto);
    expect(service.updateProfile).toHaveBeenCalledWith('u1', dto);
    expect(result).toEqual({ id: 'u1', full_name: 'Updated', message: 'Perfil actualizado' });
  });

  it('should get proposals', async () => {
    const result = await controller.getMyProposals(mockReq);
    expect(service.getProposals).toHaveBeenCalledWith('u1');
    expect(result).toEqual([]);
  });

  it('should update design preferences', async () => {
    const dto = { style: 'modern' } as any;
    const result = await controller.updateDesignPreferences(mockReq, dto);
    expect(service.updateDesignPreferences).toHaveBeenCalledWith('u1', dto);
    expect(result).toEqual({ message: 'Preferencias de diseño actualizadas' });
  });

  it('should create proposal', async () => {
    const dto = { title: 'New' } as any;
    const result = await controller.createMyProposal(mockReq, dto);
    expect(service.createProposal).toHaveBeenCalledWith('u1', dto);
    expect(result).toEqual({ id: 'p1', message: 'Propuesta de diseño enviada' });
  });
});
