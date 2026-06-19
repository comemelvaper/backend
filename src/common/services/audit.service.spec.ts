import { Test, TestingModule } from '@nestjs/testing';
import { AuditService } from './audit.service';
import { SupabaseService } from '../supabase/supabase.service';
import { Logger } from '@nestjs/common';

describe('AuditService', () => {
  let service: AuditService;
  let supabaseService: SupabaseService;
  let mockSupabaseClient: any;

  beforeEach(async () => {
    mockSupabaseClient = {
      from: jest.fn().mockReturnThis(),
      insert: jest.fn().mockResolvedValue({ error: null }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditService,
        {
          provide: SupabaseService,
          useValue: {
            getAdminClient: jest.fn().mockReturnValue(mockSupabaseClient),
          },
        },
      ],
    }).compile();

    service = module.get<AuditService>(AuditService);
    supabaseService = module.get<SupabaseService>(SupabaseService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('log', () => {
    const validUserId = '12345678-1234-4234-8234-123456789012';
    const action = 'update';
    const entity = 'budget';
    const entityId = 'b1';

    it('should skip log if userId is null', async () => {
      const spy = jest.spyOn(Logger.prototype, 'debug').mockImplementation();
      await service.log(null, action, entity, entityId);
      expect(mockSupabaseClient.from).not.toHaveBeenCalled();
      spy.mockRestore();
    });

    it('should skip log if userId is invalid UUID', async () => {
      const spy = jest.spyOn(Logger.prototype, 'debug').mockImplementation();
      await service.log('invalid-uuid', action, entity, entityId);
      expect(mockSupabaseClient.from).not.toHaveBeenCalled();
      spy.mockRestore();
    });

    it('should log successfully with valid userId', async () => {
      const oldData = { val: 1 };
      const newData = { val: 2 };

      await service.log(validUserId, action, entity, entityId, oldData, newData);

      expect(mockSupabaseClient.from).toHaveBeenCalledWith('audit_logs');
      expect(mockSupabaseClient.insert).toHaveBeenCalledWith({
        user_id: validUserId,
        action,
        entity_type: entity,
        entity_id: entityId,
        old_data: oldData,
        new_data: newData,
      });
    });

    it('should log error if Supabase insert fails', async () => {
      const errorMsg = 'DB Error';
      mockSupabaseClient.insert.mockResolvedValueOnce({ error: { message: errorMsg } });
      const spy = jest.spyOn(Logger.prototype, 'error').mockImplementation();

      await service.log(validUserId, action, entity, entityId);

      expect(spy).toHaveBeenCalledWith(`Audit log failed: ${errorMsg}`);
      spy.mockRestore();
    });
  });
});
