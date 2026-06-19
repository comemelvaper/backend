import { Test, TestingModule } from '@nestjs/testing';
import { SessionStoreService } from './session-store.service';
import { SupabaseService } from '../supabase/supabase.service';
import { Logger } from '@nestjs/common';
import { createSupabaseMock } from '../../../test/utils/supabase-mock.builder';

describe('SessionStoreService', () => {
  let service: SessionStoreService;
  let mockSupabaseClient: any;

  beforeEach(async () => {
    mockSupabaseClient = createSupabaseMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SessionStoreService,
        {
          provide: SupabaseService,
          useValue: {
            getAdminClient: jest.fn().mockReturnValue(mockSupabaseClient),
          },
        },
      ],
    }).compile();

    service = module.get<SessionStoreService>(SessionStoreService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('set', () => {
    it('should set session successfully', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) => resolve({ error: null }));
      await service.set('test-key', { data: 'test' }, 3600);
      expect(mockSupabaseClient.from).toHaveBeenCalledWith('temp_sessions');
      expect(mockSupabaseClient.upsert).toHaveBeenCalled();
    });

    it('should throw error if upsert fails', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ error: { message: 'Upsert Fail' } }),
      );
      await expect(service.set('test-key', {}, 3600)).rejects.toThrow(
        'SessionStore error: Upsert Fail',
      );
    });
  });

  describe('get', () => {
    it('should return value if found and not expired', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({
          data: { value: 'test-val' },
          error: null,
        }),
      );
      const result = await service.get('test-key');
      expect(result).toBe('test-val');
      expect(mockSupabaseClient.select).toHaveBeenCalledWith('value');
      expect(mockSupabaseClient.gt).toHaveBeenCalledWith('expires_at', expect.any(String));
    });

    it('should return null if not found', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ data: null, error: null }),
      );
      const result = await service.get('test-key');
      expect(result).toBeNull();
    });

    it('should return null and log error if fetch fails', async () => {
      const loggerSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({
          data: null,
          error: { message: 'Fetch Fail' },
        }),
      );
      const result = await service.get('test-key');
      expect(result).toBeNull();
      expect(loggerSpy).toHaveBeenCalledWith(expect.stringContaining('Error getting session'));
      loggerSpy.mockRestore();
    });
  });

  describe('delete', () => {
    it('should delete session successfully', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) => resolve({ error: null }));
      await service.delete('test-key');
      expect(mockSupabaseClient.from).toHaveBeenCalledWith('temp_sessions');
      expect(mockSupabaseClient.delete).toHaveBeenCalled();
      expect(mockSupabaseClient.eq).toHaveBeenCalledWith('key', 'test-key');
    });

    it('should log error if delete fails', async () => {
      const loggerSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ error: { message: 'Delete Fail' } }),
      );
      await service.delete('test-key');
      expect(loggerSpy).toHaveBeenCalled();
      loggerSpy.mockRestore();
    });
  });

  describe('cleanup', () => {
    it('should cleanup expired sessions', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({ count: 5, error: null }),
      );
      const loggerSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      const result = await service.cleanup();
      expect(result).toBe(5);
      expect(mockSupabaseClient.lt).toHaveBeenCalledWith('expires_at', expect.any(String));
      expect(loggerSpy).toHaveBeenCalledWith('Cleanup: Deleted 5 expired sessions.');
      loggerSpy.mockRestore();
    });

    it('should return 0 if error during cleanup', async () => {
      mockSupabaseClient.then.mockImplementationOnce((resolve: any) =>
        resolve({
          count: 0,
          error: { message: 'Cleanup Fail' },
        }),
      );
      const loggerSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const result = await service.cleanup();
      expect(result).toBe(0);
      expect(loggerSpy).toHaveBeenCalled();
      loggerSpy.mockRestore();
    });
  });
});
