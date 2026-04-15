import { Test, TestingModule } from '@nestjs/testing';
import { InternalServerErrorException, NotFoundException, Logger } from '@nestjs/common';
import { ProfilesService } from './profiles.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('ProfilesService', () => {
  let service: ProfilesService;
  let module: TestingModule;

  const makeChain = () => ({
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue({ data: null, error: null }),
    maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
  });

  let mockChain: ReturnType<typeof makeChain>;
  const mockSupabaseService = { getAdminClient: jest.fn() };

  const mockProfile = {
    id: 'u1',
    full_name: 'Juan Pérez',
    email: 'juan@test.com',
    phone: '+34666777888',
    address: 'Calle 1',
    role: 'user',
    two_factor_enabled: false,
    design_preferences: null,
    created_at: '2024-01-01',
    updated_at: '2024-01-01',
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    mockChain = makeChain();
    mockSupabaseService.getAdminClient.mockReturnValue(mockChain);

    module = await Test.createTestingModule({
      providers: [ProfilesService, { provide: SupabaseService, useValue: mockSupabaseService }],
    }).compile();

    service = module.get<ProfilesService>(ProfilesService);
  });

  afterEach(async () => {
    await module.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // ─── getProfile ───────────────────────────────────────────────────────────

  describe('getProfile()', () => {
    it('should return a profile for a valid userId', async () => {
      mockChain.single.mockResolvedValueOnce({ data: mockProfile, error: null });

      const result = await service.getProfile('u1');

      expect(result).toEqual(mockProfile);
      expect(mockChain.from).toHaveBeenCalledWith('profiles');
      expect(mockChain.eq).toHaveBeenCalledWith('id', 'u1');
    });

    it('should throw NotFoundException when profile not found', async () => {
      mockChain.single.mockResolvedValueOnce({
        data: null,
        error: { message: 'Not found' },
      });

      await expect(service.getProfile('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  // ─── updateProfile ────────────────────────────────────────────────────────

  describe('updateProfile()', () => {
    it('should update and return the profile', async () => {
      const updatedProfile = { ...mockProfile, full_name: 'Juan Updated' };
      mockChain.single.mockResolvedValueOnce({ data: updatedProfile, error: null });

      const result = await service.updateProfile('u1', { full_name: 'Juan Updated' });

      expect(result.full_name).toBe('Juan Updated');
      expect(mockChain.update).toHaveBeenCalledWith({ full_name: 'Juan Updated' });
    });

    it('should throw InternalServerErrorException on update error', async () => {
      mockChain.single.mockResolvedValueOnce({
        data: null,
        error: { message: 'Update error' },
      });

      await expect(service.updateProfile('u1', { full_name: 'Test' })).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  // ─── getProposals ─────────────────────────────────────────────────────────

  describe('getProposals()', () => {
    it('should return proposals for a user', async () => {
      const proposals = [{ id: 'prop-1', user_id: 'u1', title: 'Mi diseño', status: 'requested' }];
      mockChain.order.mockResolvedValueOnce({ data: proposals, error: null });

      const result = await service.getProposals('u1');

      expect(result).toEqual(proposals);
      expect(mockChain.from).toHaveBeenCalledWith('design_proposals');
    });

    it('should throw InternalServerErrorException on DB error', async () => {
      mockChain.order.mockResolvedValueOnce({
        data: null,
        error: { message: 'DB error' },
      });

      await expect(service.getProposals('u1')).rejects.toThrow(InternalServerErrorException);
    });

    it('should return empty array when user has no proposals', async () => {
      mockChain.order.mockResolvedValueOnce({ data: null, error: null });

      const result = await service.getProposals('u1');

      expect(result).toEqual([]);
    });
  });

  // ─── updateDesignPreferences ──────────────────────────────────────────────

  describe('updateDesignPreferences()', () => {
    it('should update design preferences and return the profile', async () => {
      const updatedProfile = { ...mockProfile, design_preferences: { style: 'minimalista' } };
      mockChain.single.mockResolvedValueOnce({ data: updatedProfile, error: null });

      const result = await service.updateDesignPreferences('u1', {
        style: 'minimalista',
        colors: ['#fff'],
        referenceImages: [],
        comments: 'Algo simple',
      });

      expect(result.design_preferences).toEqual({ style: 'minimalista' });
    });

    it('should throw InternalServerErrorException on DB error', async () => {
      mockChain.single.mockResolvedValueOnce({
        data: null,
        error: { message: 'Update error' },
      });

      await expect(
        service.updateDesignPreferences('u1', {
          style: 'minimalista',
          colors: [],
          referenceImages: [],
          comments: '',
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  // ─── createProposal ───────────────────────────────────────────────────────

  describe('createProposal()', () => {
    it('should create a new proposal for a user', async () => {
      const newProposal = {
        id: 'prop-1',
        user_id: 'u1',
        title: 'Mi diseño personalizado',
        status: 'requested',
        description: 'Quiero una taza con mi foto',
      };
      mockChain.single.mockResolvedValueOnce({ data: newProposal, error: null });

      const result = await service.createProposal('u1', {
        title: 'Mi diseño personalizado',
        description: 'Quiero una taza con mi foto',
      });

      expect(result).toEqual(newProposal);
      expect(mockChain.from).toHaveBeenCalledWith('design_proposals');
    });

    it('should throw InternalServerErrorException on insert error', async () => {
      mockChain.single.mockResolvedValueOnce({
        data: null,
        error: { message: 'Insert error' },
      });

      await expect(
        service.createProposal('u1', { title: 'Test', description: 'Test' }),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });
});
