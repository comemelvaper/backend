import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SocialSyncService, APIFY_POLL_INTERVAL_MS, APIFY_TIMEOUT_MS } from './social-sync.service';
import { SupabaseService } from '../../common/supabase/supabase.service';

describe('SocialSyncService', () => {
  let service: SocialSyncService;
  let configService: ConfigService;
  let supabaseService: any;

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    jest.useFakeTimers();

    supabaseService = {
      getAdminClient: jest.fn().mockReturnValue({
        storage: {
          from: jest.fn().mockReturnThis(),
          upload: jest.fn().mockResolvedValue({ error: null }),
          getPublicUrl: jest
            .fn()
            .mockReturnValue({ data: { publicUrl: 'http://cdn.com/file.jpg' } }),
        },
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SocialSyncService,
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue('fake-apify-token') },
        },
        { provide: SupabaseService, useValue: supabaseService },
      ],
    }).compile();

    service = module.get<SocialSyncService>(SocialSyncService);
    configService = module.get<ConfigService>(ConfigService);

    // Mock global fetch
    global.fetch = jest.fn() as jest.Mock;
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('syncInstagram()', () => {
    it('should throw ConflictException if sync in progress', async () => {
      (service as any).syncLock = true;
      await expect(service.syncInstagram()).rejects.toThrow(ConflictException);
    });

    it('should complete full sync cycle (Trigger -> Poll -> Fetch -> Map)', async () => {
      const mockRunId = 'run-123';
      const mockDatasetId = 'ds-123';

      // 1. Trigger
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { id: mockRunId } }),
      });
      // 2. Poll Status (SUCCEEDED)
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { status: 'SUCCEEDED', defaultDatasetId: mockDatasetId } }),
      });
      // 3. Fetch Items
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => [
          { id: 'i1', shortCode: 'sc1', displayUrl: 'http://ig.com/1.jpg', type: 'Image' },
        ],
      });
      // 4. Download Image (uploadImageToStorage)
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        headers: { get: () => 'image/jpeg' },
        arrayBuffer: async () => new ArrayBuffer(8),
      });

      const syncPromise = service.syncInstagram();

      // Fast-forward through the polling interval
      await jest.advanceTimersByTimeAsync(5000);

      const res = await syncPromise;
      expect(Array.isArray(res)).toBe(true);
      if (Array.isArray(res)) {
        expect(res).toHaveLength(1);
        expect(res[0].source).toBe('instagram');
      }
    });

    it('should handle Apify failure gracefully', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: async () => 'Error',
      });
      const res = await service.syncInstagram();
      expect((res as any).unavailable).toBe(true);
    });
  });

  describe('syncTikTok()', () => {
    it('should return empty array if no token', async () => {
      jest.spyOn(configService, 'get').mockReturnValue(null);
      const res = await service.syncTikTok();
      expect(res).toEqual([]);
    });

    it('should complete full TikTok sync cycle', async () => {
      const mockRunId = 'run-tt';
      const mockDatasetId = 'ds-tt';

      // 1. Trigger
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { id: mockRunId } }),
      });
      // 2. Poll Status
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { status: 'SUCCEEDED', defaultDatasetId: mockDatasetId } }),
      });
      // 3. Fetch Items
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => [
          {
            id: 'tt1',
            text: 'TT Caption',
            coverUrl: 'http://tt.com/1.jpg',
            createTime: 1234567890,
          },
        ],
      });
      // 4. Download Image
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        headers: { get: () => 'image/png' },
        arrayBuffer: async () => new ArrayBuffer(8),
      });

      const syncPromise = service.syncTikTok();
      await jest.advanceTimersByTimeAsync(5000);
      const res = await syncPromise;

      expect(res).toHaveLength(1);
      expect(res[0].source).toBe('tiktok');
      expect(res[0].title).toBe('TT Caption');
    });

    it('should handle TikTok start failure gracefully', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 403,
        text: async () => 'Forbidden',
      });
      const res = await service.syncTikTok();
      expect(res).toEqual([]);
    });
  });

  describe('polling and image helper errors', () => {
    it('should throw Error if Apify run fails', async () => {
      jest.useFakeTimers();
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({ data: { status: 'FAILED' } }),
      });

      const pollPromise = (service as any).pollApifyRun('run-fail', 'token');

      // Advance timers synchronously
      jest.advanceTimersByTime(APIFY_POLL_INTERVAL_MS);

      // Allow the promise to settle
      await Promise.resolve();
      await Promise.resolve();

      await expect(pollPromise).rejects.toThrow('ended with status: FAILED');
      jest.useRealTimers();
    });

    it('should timeout if polling takes too long', async () => {
      jest.useFakeTimers();
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({ data: { status: 'RUNNING' } }),
      });

      const pollPromise = (service as any).pollApifyRun('r1', 't1');

      // Advance timers synchronously enough to exceed deadline
      jest.advanceTimersByTime(APIFY_TIMEOUT_MS + APIFY_POLL_INTERVAL_MS);

      await Promise.resolve();
      await Promise.resolve();

      await expect(pollPromise).rejects.toThrow('did not complete within 180s');
      jest.useRealTimers();
    }, 20000);

    it('should fallback to cdnUrl if image download fails', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 404,
      });
      const res = await (service as any).uploadImageToStorage(
        'http://cdn.com/fail.jpg',
        'instagram',
        'k1',
      );
      expect(res).toBe('http://cdn.com/fail.jpg');
    });

    it('should fallback to cdnUrl if supabase upload fails', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        headers: { get: () => 'image/jpeg' },
        arrayBuffer: async () => new ArrayBuffer(8),
      });
      supabaseService
        .getAdminClient()
        .storage.upload.mockResolvedValueOnce({ error: { message: 'DB Fail' } });

      const res = await (service as any).uploadImageToStorage(
        'http://cdn.com/ok.jpg',
        'instagram',
        'k2',
      );
      expect(res).toBe('http://cdn.com/ok.jpg');
    });
  });
});
