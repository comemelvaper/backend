import { Test, TestingModule } from '@nestjs/testing';
import { InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { WorkTrackerService } from './work-tracker.service';
import type { CreateWorkEntryDto } from './dto/create-work-entry.dto';
import type { UpdateWorkEntryDto } from './dto/update-work-entry.dto';
import type { WorkEntryItemDto } from './dto/create-work-entry.dto';
import type { UpdateWorkEntryItemDto } from './dto/update-work-entry.dto';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('WorkTrackerService', () => {
  let service: WorkTrackerService;
  let module: TestingModule;
  let mockAdminClient: Record<string, jest.Mock>;
  let mockSupabaseService: Record<string, jest.Mock>;

  const buildMockChain = (terminalResult?: unknown): Record<string, jest.Mock> => {
    const chain: Record<string, jest.Mock> = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      ilike: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn(),
      single: jest.fn(),
    };
    if (terminalResult !== undefined) {
      chain.range.mockResolvedValue(terminalResult);
      chain.single.mockResolvedValue(terminalResult);
    }
    return chain;
  };

  beforeEach(async () => {
    mockAdminClient = buildMockChain();
    mockSupabaseService = {
      getClient: jest.fn(),
      getAdminClient: jest.fn().mockReturnValue(mockAdminClient),
    };

    module = await Test.createTestingModule({
      providers: [WorkTrackerService, { provide: SupabaseService, useValue: mockSupabaseService }],
    }).compile();

    service = module.get<WorkTrackerService>(WorkTrackerService);
  });

  afterEach(async () => {
    jest.clearAllMocks();
    await module.close();
  });

  it('deberia estar definido', () => {
    expect(service).toBeDefined();
  });

  // ─── findAll ─────────────────────────────────────────────────────────────

  describe('findAll()', () => {
    it('deberia devolver registros paginados correctamente', async () => {
      const mockData = [
        { id: '1', client_name: 'Juan', work_entry_items: [] },
        { id: '2', client_name: 'Maria', work_entry_items: [] },
      ];

      // countQuery chain
      const countChain = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockResolvedValue({ count: 2 }),
      };
      // dataQuery chain
      const dataChain = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        range: jest.fn().mockResolvedValue({ data: mockData, error: null }),
      };

      let callCount = 0;
      const client = {
        from: jest.fn().mockImplementation(() => {
          callCount++;
          return callCount === 1 ? countChain : dataChain;
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      const result = await service.findAll(1, 20);

      expect(result.data).toHaveLength(2);
      expect(result.meta.page).toBe(1);
      expect(result.meta.total).toBe(2);
      expect(result.meta.totalPages).toBe(1);
    });

    it('deberia aplicar filtro de busqueda por client_name', async () => {
      const countChain = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        ilike: jest.fn().mockResolvedValue({ count: 1 }),
      };
      const dataChain = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        ilike: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        range: jest.fn().mockResolvedValue({
          data: [{ id: '1', client_name: 'Juan' }],
          error: null,
        }),
      };

      let callCount = 0;
      const client = {
        from: jest.fn().mockImplementation(() => {
          callCount++;
          return callCount === 1 ? countChain : dataChain;
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      const result = await service.findAll(1, 20, 'Juan');

      expect(result.data).toHaveLength(1);
      expect(dataChain.ilike).toHaveBeenCalledWith('client_name', '%Juan%');
    });

    it('deberia filtrar por is_completed', async () => {
      const countChain = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({ count: 0 }),
      };
      const dataChain = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        range: jest.fn().mockResolvedValue({ data: [], error: null }),
      };

      let callCount = 0;
      const client = {
        from: jest.fn().mockImplementation(() => {
          callCount++;
          return callCount === 1 ? countChain : dataChain;
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      const result = await service.findAll(1, 20, undefined, true);

      expect(result.data).toHaveLength(0);
      expect(countChain.eq).toHaveBeenCalledWith('is_completed', true);
    });

    it('deberia lanzar InternalServerErrorException cuando la DB falla', async () => {
      const countChain = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockResolvedValue({ count: 0 }),
      };
      const dataChain = {
        from: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        range: jest.fn().mockResolvedValue({
          data: null,
          error: { message: 'DB connection error' },
        }),
      };

      let callCount = 0;
      const client = {
        from: jest.fn().mockImplementation(() => {
          callCount++;
          return callCount === 1 ? countChain : dataChain;
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await expect(service.findAll()).rejects.toThrow(InternalServerErrorException);
    });
  });

  // ─── findOne ─────────────────────────────────────────────────────────────

  describe('findOne()', () => {
    it('deberia devolver un registro de trabajo por ID', async () => {
      const mockEntry = { id: '1', client_name: 'Juan', work_entry_items: [] };
      const client = buildMockChain();
      client.single.mockResolvedValue({ data: mockEntry, error: null });
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      const result = await service.findOne('1');

      expect(result.id).toBe('1');
      expect(result.client_name).toBe('Juan');
    });

    it('deberia lanzar NotFoundException cuando no existe el registro', async () => {
      const client = buildMockChain();
      client.single.mockResolvedValue({
        data: null,
        error: { message: 'Not found' },
      });
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await expect(service.findOne('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  // ─── create ──────────────────────────────────────────────────────────────

  describe('create()', () => {
    it('deberia crear un registro de trabajo correctamente', async () => {
      const mockCreated = { id: 'new-1', client_name: 'Maria' };
      const mockFull = {
        id: 'new-1',
        client_name: 'Maria',
        work_entry_items: [],
      };

      // Create chain: insert → select → single returns created entry
      // findOne chain: from → select → eq → single returns full entry
      const insertCalled = false;
      const client = {
        from: jest.fn().mockImplementation((table: string) => {
          if (table === 'work_entries' && !insertCalled) {
            return {
              insert: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnValue({
                  single: jest.fn().mockResolvedValue({
                    data: mockCreated,
                    error: null,
                  }),
                }),
              }),
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  single: jest.fn().mockImplementation(() => {
                    return Promise.resolve({ data: mockFull, error: null });
                  }),
                }),
              }),
            };
          }
          return {
            insert: jest.fn().mockResolvedValue({ error: null }),
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({ data: mockFull, error: null }),
              }),
            }),
          };
        }),
      };

      mockSupabaseService.getAdminClient.mockReturnValue(client);

      const dto = {
        client_name: 'Maria',
        is_registered: false,
        items: [
          {
            product_name: 'Taza',
            quantity_ordered: 10,
            unit_price: 15,
          },
        ],
      };

      const result = await service.create(dto as unknown as CreateWorkEntryDto);

      expect(result).toBeDefined();
      expect(client.from).toHaveBeenCalledWith('work_entries');
    });

    it('deberia lanzar InternalServerErrorException cuando falla el insert', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: null,
                error: { message: 'Insert failed' },
              }),
            }),
          }),
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      const dto = {
        client_name: 'Test',
        is_registered: false,
        items: [],
      };

      await expect(service.create(dto as unknown as CreateWorkEntryDto)).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  // ─── update ──────────────────────────────────────────────────────────────

  describe('update()', () => {
    it('deberia marcar is_completed y setear completed_at', async () => {
      let capturedUpdate: Record<string, unknown> | null = null;
      const mockFull = {
        id: '1',
        client_name: 'Juan',
        is_completed: true,
        completed_at: '2025-01-01',
        work_entry_items: [],
      };

      const client = {
        from: jest.fn().mockImplementation((table: string) => {
          if (table === 'work_entries') {
            return {
              update: jest.fn().mockImplementation((data: Record<string, unknown>) => {
                capturedUpdate = data;
                return {
                  eq: jest.fn().mockResolvedValue({ error: null }),
                };
              }),
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  single: jest.fn().mockResolvedValue({ data: mockFull, error: null }),
                }),
              }),
            };
          }
          return { select: jest.fn().mockReturnThis() };
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await service.update('1', {
        is_completed: true,
      } as unknown as UpdateWorkEntryDto);

      expect(capturedUpdate).not.toBeNull();
      expect(capturedUpdate!['is_completed']).toBe(true);
      expect(capturedUpdate!['completed_at']).toBeDefined();
      expect(capturedUpdate!['completed_at']).not.toBeNull();
    });

    it('deberia setear completed_at a null cuando is_completed es false', async () => {
      let capturedUpdate: Record<string, unknown> | null = null;
      const mockFull = {
        id: '1',
        client_name: 'Juan',
        is_completed: false,
        completed_at: null,
        work_entry_items: [],
      };

      const client = {
        from: jest.fn().mockImplementation(() => ({
          update: jest.fn().mockImplementation((data: Record<string, unknown>) => {
            capturedUpdate = data;
            return { eq: jest.fn().mockResolvedValue({ error: null }) };
          }),
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: mockFull, error: null }),
            }),
          }),
        })),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await service.update('1', {
        is_completed: false,
      } as unknown as UpdateWorkEntryDto);

      expect(capturedUpdate!['completed_at']).toBeNull();
    });

    it('deberia lanzar InternalServerErrorException cuando falla el update', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: { message: 'Update failed' } }),
          }),
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await expect(
        service.update('1', {
          client_name: 'Nuevo',
        } as unknown as UpdateWorkEntryDto),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  // ─── remove ──────────────────────────────────────────────────────────────

  describe('remove()', () => {
    it('deberia eliminar un registro correctamente', async () => {
      const client = buildMockChain();
      client.eq.mockResolvedValue({ error: null });
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await expect(service.remove('1')).resolves.toBeUndefined();
      expect(client.from).toHaveBeenCalledWith('work_entries');
      expect(client.delete).toHaveBeenCalled();
    });

    it('deberia lanzar InternalServerErrorException cuando falla el delete', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          delete: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: { message: 'Delete failed' } }),
          }),
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await expect(service.remove('1')).rejects.toThrow(InternalServerErrorException);
    });
  });

  // ─── addItem ─────────────────────────────────────────────────────────────

  describe('addItem()', () => {
    it('deberia agregar un item a un registro existente', async () => {
      const mockItem = {
        id: 'item-1',
        product_name: 'Taza',
        work_entry_id: '1',
      };
      // findOne must succeed first
      const client = {
        from: jest.fn().mockImplementation((table: string) => {
          if (table === 'work_entries') {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  single: jest.fn().mockResolvedValue({
                    data: { id: '1', client_name: 'Juan' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          // work_entry_items
          return {
            insert: jest.fn().mockReturnValue({
              select: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({ data: mockItem, error: null }),
              }),
            }),
          };
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      const result = await service.addItem('1', {
        product_name: 'Taza',
        quantity_ordered: 5,
      } as unknown as WorkEntryItemDto);

      expect(result.product_name).toBe('Taza');
    });
  });

  // ─── updateItem ──────────────────────────────────────────────────────────

  describe('updateItem()', () => {
    it('deberia actualizar un item correctamente', async () => {
      const mockUpdated = { id: 'item-1', quantity_completed: 5 };
      const client = {
        from: jest.fn().mockReturnValue({
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              select: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({ data: mockUpdated, error: null }),
              }),
            }),
          }),
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      const result = await service.updateItem('item-1', {
        quantity_completed: 5,
      } as unknown as UpdateWorkEntryItemDto);

      expect(result.quantity_completed).toBe(5);
    });

    it('deberia lanzar InternalServerErrorException cuando falla', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              select: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({
                  data: null,
                  error: { message: 'Update failed' },
                }),
              }),
            }),
          }),
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await expect(
        service.updateItem('item-1', {
          quantity_completed: 5,
        } as unknown as UpdateWorkEntryItemDto),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  // ─── removeItem ──────────────────────────────────────────────────────────

  describe('removeItem()', () => {
    it('deberia eliminar un item correctamente', async () => {
      const client = {
        from: jest.fn().mockReturnValue({
          delete: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: null }),
          }),
        }),
      };
      mockSupabaseService.getAdminClient.mockReturnValue(client);

      await expect(service.removeItem('item-1')).resolves.toBeUndefined();
    });

    it('should throw InternalServerErrorException when fails to remove item', async () => {
      const chain = buildMockChain();
      chain.eq.mockResolvedValue({ error: { message: 'Delete failed' } });
      mockSupabaseService.getAdminClient.mockReturnValue(chain);
      await expect(service.removeItem('item-1')).rejects.toThrow(InternalServerErrorException);
    });

    it('should log error if items insertion fails during create', async () => {
      const loggerSpy = jest.spyOn(service['logger'], 'error');
      const chain = buildMockChain();

      // Mock for entry creation
      const insertMock = jest
        .fn()
        .mockReturnValueOnce({
          // for work_entries
          select: jest.fn().mockReturnValue({
            single: jest.fn().mockResolvedValue({ data: { id: 'entry-1' }, error: null }),
          }),
        })
        .mockResolvedValueOnce({ error: { message: 'Items fail' } }); // for work_entry_items

      chain.insert = insertMock;
      mockSupabaseService.getAdminClient.mockReturnValue(chain);
      jest.spyOn(service, 'findOne').mockResolvedValue({ id: 'entry-1' } as any);

      await service.create({
        client_name: 'Test',
        items: [{ product_name: 'P1', quantity_ordered: 1 }],
      } as any);
      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringContaining('Error creating work entry items'),
      );
    });

    it('should update registered_user_id and materials_arrived', async () => {
      const chain = buildMockChain();
      mockSupabaseService.getAdminClient.mockReturnValue(chain);
      jest.spyOn(service, 'findOne').mockResolvedValue({ id: '1' } as any);

      await service.update('1', { registered_user_id: 'user-123', materials_arrived: true });
      expect(chain.update).toHaveBeenCalledWith(
        expect.objectContaining({
          registered_user_id: 'user-123',
          materials_arrived: true,
        }),
      );
    });

    it('should throw InternalServerErrorException when addItem fails', async () => {
      jest.spyOn(service, 'findOne').mockResolvedValue({ id: '1' } as any);
      mockSupabaseService.getAdminClient.mockReturnValue(
        buildMockChain({
          data: null,
          error: { message: 'Fail' },
        }),
      );
      await expect(
        service.addItem('1', { product_name: 'P1', quantity_ordered: 1 } as any),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });
});
