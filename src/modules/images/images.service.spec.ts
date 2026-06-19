import { Test, TestingModule } from '@nestjs/testing';
import { ImagesService } from './images.service';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { BadRequestException, NotFoundException, BadGatewayException } from '@nestjs/common';

describe('ImagesService', () => {
  let service: ImagesService;
  let configService: any;
  let supabaseService: any;
  let cacheManager: any;

  beforeEach(async () => {
    configService = {
      get: jest.fn((key: string) => {
        if (key === 'SUPABASE_URL') return 'https://supabase.co';
        return null;
      }),
    };

    supabaseService = {
      getAdminClient: jest.fn().mockReturnValue({
        storage: {
          from: jest.fn().mockReturnThis(),
          createSignedUrl: jest
            .fn()
            .mockResolvedValue({ data: { signedUrl: 'https://signed.url' }, error: null }),
        },
      }),
    };

    cacheManager = {
      get: jest.fn(),
      set: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ImagesService,
        { provide: ConfigService, useValue: configService },
        { provide: SupabaseService, useValue: supabaseService },
        { provide: CACHE_MANAGER, useValue: cacheManager },
      ],
    }).compile();

    service = module.get<ImagesService>(ImagesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getPublicRedirectUrl', () => {
    it('should return public URL for public bucket', () => {
      const url = service.getPublicRedirectUrl('product-images', 'test.jpg', {});
      expect(url).toBe('https://supabase.co/storage/v1/object/public/product-images/test.jpg');
    });

    it('should return transformation URL if requested', () => {
      const url = service.getPublicRedirectUrl('product-images', 'test.jpg', { width: 100 });
      expect(url).toContain('/render/image/public/');
      expect(url).toContain('width=100');
    });

    it('should return null for private bucket', () => {
      const url = service.getPublicRedirectUrl('marta-assets', 'test.jpg', {});
      expect(url).toBeNull();
    });
  });

  describe('validateBucket', () => {
    it('should throw BadRequestException for invalid bucket', () => {
      expect(() => service.validateBucket('invalid')).toThrow(BadRequestException);
    });
  });

  describe('validatePath', () => {
    it('should throw for invalid paths', () => {
      expect(() => service.validatePath('')).toThrow(BadRequestException);
      expect(() => service.validatePath('../outside')).toThrow(BadRequestException);
      expect(() => service.validatePath('/absolute')).toThrow(BadRequestException);
    });
  });

  describe('getMediaStream', () => {
    it('should throw NotFoundException on negative cache hit', async () => {
      cacheManager.get.mockResolvedValue({ notFound: true });
      await expect(service.getMediaStream('bucket', 'path', {})).rejects.toThrow(NotFoundException);
    });

    it('should return from cache for images', async () => {
      const mockBody = Buffer.from('data');
      cacheManager.get.mockResolvedValue({
        body: mockBody,
        headers: { 'content-type': 'image/jpeg' },
        status: 200,
      });

      const result = await service.getMediaStream('bucket', 'test.jpg', {});
      expect(result.status).toBe(200);
      const reader = result.body.getReader();
      const { value } = await reader.read();
      expect(value).toEqual(mockBody);
    });

    it('should fetch and cache if miss', async () => {
      cacheManager.get.mockResolvedValue(null);
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'image/jpeg', 'content-length': '10' }),
        arrayBuffer: jest.fn().mockResolvedValue(new ArrayBuffer(10)),
      });

      const result = await service.getMediaStream('product-images', 'test.jpg', {});
      expect(result.status).toBe(200);
      expect(cacheManager.set).toHaveBeenCalled();
    });

    it('should handle singleflight concurrent requests', async () => {
      let cachedData: any = null;
      cacheManager.get.mockImplementation(async () => cachedData);
      cacheManager.set.mockImplementation(async (key: string, val: any) => {
        if (key.includes('test.jpg')) cachedData = val;
      });

      let fetchCount = 0;
      global.fetch = jest.fn().mockImplementation(async () => {
        fetchCount++;
        await new Promise((r) => setTimeout(r, 100));
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'image/jpeg', 'content-length': '10' }),
          arrayBuffer: jest.fn().mockResolvedValue(new ArrayBuffer(10)),
        };
      });

      const p1 = service.getMediaStream('product-images', 'test.jpg', {});
      await new Promise((r) => setTimeout(r, 10));
      const p2 = service.getMediaStream('product-images', 'test.jpg', {});

      const [res1, res2] = await Promise.all([p1, p2]);

      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);
      expect(fetchCount).toBe(1);
    });

    it('should fetch directly for videos (no singleflight)', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 206,
        headers: new Headers({ 'content-type': 'video/mp4' }),
        body: new ReadableStream(),
      });
      const result = await service.getMediaStream('marta-assets', 'test.mp4', {
        rangeHeader: 'bytes=0-100',
      });
      expect(result.status).toBe(206);
    });

    it('should throw BadRequestException if image exceeds size', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({
          'content-type': 'image/jpeg',
          'content-length': (20 * 1024 * 1024).toString(),
        }),
      });
      await expect(service.getMediaStream('product-images', 'big.jpg', {})).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadGatewayException if Supabase returns error', async () => {
      global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 502 });
      await expect(service.getMediaStream('product-images', 'test.jpg', {})).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('should pass accept header to fetch', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'image/jpeg', 'content-length': '10' }),
        arrayBuffer: jest.fn().mockResolvedValue(new ArrayBuffer(10)),
      });
      await service.getMediaStream('product-images', 'test.jpg', { acceptHeader: 'image/webp' });
      expect(global.fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({ Accept: 'image/webp' }),
        }),
      );
    });
  });

  describe('fetchAndCache Errors', () => {
    it('should handle 404 and set negative cache', async () => {
      global.fetch = jest.fn().mockResolvedValue({ status: 404, ok: false });
      await expect(service.getMediaStream('bucket', 'test.jpg', {})).rejects.toThrow(
        NotFoundException,
      );
      expect(cacheManager.set).toHaveBeenCalledWith(
        expect.any(String),
        { notFound: true },
        300_000,
      );
    });

    it('should throw BadGatewayException on fetch failure', async () => {
      global.fetch = jest.fn().mockRejectedValue(new Error('Network error'));
      await expect(service.getMediaStream('bucket', 'test.jpg', {})).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('should throw BadRequestException for non-media content', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'text/plain' }),
      });
      await expect(service.getMediaStream('bucket', 'test.jpg', {})).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('getSignedUrl Transformations', () => {
    it('should handle avif from accept header', async () => {
      await (service as any).getSignedUrl('bucket', 'test.jpg', {
        width: 100,
        acceptHeader: 'image/avif',
      });
      expect(supabaseService.getAdminClient().storage.from().createSignedUrl).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Number),
        expect.objectContaining({
          transform: expect.objectContaining({ format: 'avif' }),
        }),
      );
    });

    it('should handle webp from accept header', async () => {
      await (service as any).getSignedUrl('bucket', 'test.jpg', {
        width: 100,
        acceptHeader: 'image/webp',
      });
      expect(supabaseService.getAdminClient().storage.from().createSignedUrl).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Number),
        expect.objectContaining({
          transform: expect.objectContaining({ format: 'webp' }),
        }),
      );
    });
  });

  describe('getSignedUrl Errors', () => {
    it('should throw BadGatewayException if signed URL generation fails', async () => {
      supabaseService
        .getAdminClient()
        .storage.from()
        .createSignedUrl.mockResolvedValue({
          data: null,
          error: { message: 'Supabase fail' },
        });
      await expect((service as any).getSignedUrl('bucket', 'test.jpg', {})).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('should throw BadGatewayException if signed transform URL fails', async () => {
      supabaseService
        .getAdminClient()
        .storage.from()
        .createSignedUrl.mockResolvedValue({
          data: null,
          error: { message: 'Supabase transform fail' },
        });
      await expect(
        (service as any).getSignedUrl('bucket', 'test.jpg', { width: 100 }),
      ).rejects.toThrow(BadGatewayException);
    });
  });
});
