import { Test, TestingModule } from '@nestjs/testing';
import { BudgetsRepository } from './budgets.repository';
import { SupabaseService } from '../../../common/supabase/supabase.service';
import { InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { createSupabaseMock } from '../../../../test/utils/supabase-mock.builder';

describe('BudgetsRepository', () => {
  let repository: BudgetsRepository;
  let mockSupabaseClient: any;

  beforeEach(async () => {
    mockSupabaseClient = createSupabaseMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BudgetsRepository,
        {
          provide: SupabaseService,
          useValue: {
            getAdminClient: jest.fn().mockReturnValue(mockSupabaseClient),
          },
        },
      ],
    }).compile();

    repository = module.get<BudgetsRepository>(BudgetsRepository);
  });

  it('should be defined', () => {
    expect(repository).toBeDefined();
  });

  describe('findByIdWithProfile', () => {
    it('should return a budget with profile successfully', async () => {
      const mockData = { id: '1', title: 'Test' };
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ data: mockData, error: null }),
      );

      const result = await repository.findByIdWithProfile('1');
      expect(result).toEqual(mockData);
      expect(mockSupabaseClient.from).toHaveBeenCalledWith('design_proposals');
    });

    it('should filter by userId if provided', async () => {
      mockSupabaseClient.single.mockResolvedValueOnce({ data: { id: '1' }, error: null });
      await repository.findByIdWithProfile('1', 'user1');
      expect(mockSupabaseClient.eq).toHaveBeenCalledWith('user_id', 'user1');
    });

    it('should throw NotFoundException if not found', async () => {
      mockSupabaseClient.single.mockResolvedValueOnce({
        data: null,
        error: { message: 'Not found' },
      });
      await expect(repository.findByIdWithProfile('1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateStatus', () => {
    it('should update status successfully', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) => resolve({ error: null }));
      await repository.updateStatus('1', 'accepted');
      expect(mockSupabaseClient.update).toHaveBeenCalledWith({ status: 'accepted' });
    });

    it('should throw InternalServerErrorException if update fails', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ error: { message: 'Fail' } }),
      );
      await expect(repository.updateStatus('1', 'accepted')).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('updatePaymentIntent', () => {
    it('should update payment intent successfully', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) => resolve({ error: null }));
      await repository.updatePaymentIntent('1', 'pi_123');
      expect(mockSupabaseClient.update).toHaveBeenCalledWith({ payment_intent_id: 'pi_123' });
    });
  });

  describe('updatePdfUrl', () => {
    it('should update pdf url successfully', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) => resolve({ error: null }));
      await repository.updatePdfUrl('1', 'http://pdf.com');
      expect(mockSupabaseClient.update).toHaveBeenCalledWith({ client_pdf_url: 'http://pdf.com' });
    });
  });

  describe('updateBudget', () => {
    it('should update budget successfully', async () => {
      const mockData = { id: '1', title: 'Updated' };
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ data: mockData, error: null }),
      );

      const result = await repository.updateBudget('1', { title: 'Updated' });
      expect(result).toEqual(mockData);
    });

    it('should protect against emptying proposed_details items', async () => {
      const currentData = { proposed_details: { items: [{ id: 1 }] } };
      mockSupabaseClient.single.mockResolvedValueOnce({ data: currentData, error: null });

      await expect(
        repository.updateBudget('1', { proposed_details: { items: [] } as any }),
      ).rejects.toThrow('Error de integridad');
    });

    it('should throw InternalServerErrorException if update fails', async () => {
      mockSupabaseClient.single.mockResolvedValueOnce({ data: null, error: { message: 'Fail' } });
      await expect(repository.updateBudget('1', { title: 'T' })).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('createProposal', () => {
    it('should create proposal successfully', async () => {
      const mockData = { id: '1', title: 'New' };
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ data: mockData, error: null }),
      );

      const result = await repository.createProposal({ title: 'New' });
      expect(result).toEqual(mockData);
    });

    it('should throw InternalServerErrorException if creation fails', async () => {
      mockSupabaseClient.single.mockResolvedValueOnce({ data: null, error: { message: 'Fail' } });
      await expect(repository.createProposal({ title: 'T' })).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('deleteBudget', () => {
    it('should delete budget successfully', async () => {
      mockSupabaseClient.eq.mockResolvedValueOnce({ error: null });
      await repository.deleteBudget('1');
      expect(mockSupabaseClient.delete).toHaveBeenCalled();
    });

    it('should throw InternalServerErrorException if delete fails', async () => {
      mockSupabaseClient.eq.mockResolvedValueOnce({ error: { message: 'Fail' } });
      await expect(repository.deleteBudget('1')).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('getUserIdByEmail', () => {
    it('should return userId from rpc if found', async () => {
      mockSupabaseClient.rpc.mockResolvedValueOnce({ data: [{ id: 'user1' }], error: null });
      const result = await repository.getUserIdByEmail('test@test.com');
      expect(result).toBe('user1');
    });

    it('should return userId from profiles if rpc fails or returns empty', async () => {
      mockSupabaseClient.rpc.mockResolvedValueOnce({ data: [], error: null });
      mockSupabaseClient.single.mockResolvedValueOnce({ data: { id: 'user2' }, error: null });
      const result = await repository.getUserIdByEmail('test@test.com');
      expect(result).toBe('user2');
    });

    it('should return undefined if not found anywhere', async () => {
      mockSupabaseClient.rpc.mockResolvedValueOnce({ data: null, error: null });
      mockSupabaseClient.single.mockResolvedValueOnce({ data: null, error: null });
      const result = await repository.getUserIdByEmail('test@test.com');
      expect(result).toBeUndefined();
    });
  });
});
