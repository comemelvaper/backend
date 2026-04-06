import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  BadGatewayException,
  Inject,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';

export const ALLOWED_BUCKETS = [
  'product-images',
  'marta-assets',
  'review-photos',
  'client-designs',
] as const;

export type AllowedBucket = (typeof ALLOWED_BUCKETS)[number];

const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_SIZE = 200 * 1024 * 1024; // 200 MB

const ALLOWED_MEDIA_PREFIXES = ['image/', 'video/'];

const IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
  '.gif',
  '.svg',
]);

const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.mov', '.avi']);

export interface MediaProxyOptions {
  width?: number;
  height?: number;
  quality?: number;
  format?: 'webp' | 'avif' | 'auto';
  resize?: 'cover' | 'contain' | 'fill';
  acceptHeader?: string;
  rangeHeader?: string;
}

export interface MediaProxyResult {
  body: ReadableStream;
  headers: Headers;
  status: number;
}

@Injectable()
export class ImagesService {
  private readonly logger = new Logger(ImagesService.name);
  private readonly supabaseUrl: string;

  constructor(
    private readonly configService: ConfigService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {
    this.supabaseUrl = this.configService.getOrThrow<string>('SUPABASE_URL');
  }

  validateBucket(bucket: string): asserts bucket is AllowedBucket {
    if (!ALLOWED_BUCKETS.includes(bucket as AllowedBucket)) {
      throw new BadRequestException(
        `Bucket "${bucket}" is not allowed. Valid: ${ALLOWED_BUCKETS.join(', ')}`,
      );
    }
  }

  validatePath(path: string): void {
    if (!path || path.includes('..') || path.startsWith('/')) {
      throw new BadRequestException(
        'Invalid path: must be relative and cannot contain ".."',
      );
    }
  }

  async getMediaStream(
    bucket: string,
    path: string,
    options: MediaProxyOptions,
  ): Promise<MediaProxyResult> {
    const url = this.buildUrl(bucket, path, options);
    const isVideo = this.isVideoExtension(path);

    // Cache key includes bucket, path, and transformation options (including version 'v')
    const cacheKey = `media:${url}:${options.rangeHeader || 'no-range'}`;

    if (!isVideo) {
      const cached = await this.cacheManager.get<{
        body: Buffer;
        headers: Record<string, string>;
        status: number;
      }>(cacheKey);

      if (cached) {
        this.logger.debug(`Cache HIT for image: ${bucket}/${path}`);
        return {
          body: new ReadableStream({
            start(controller: ReadableStreamDefaultController): void {
              controller.enqueue(cached.body);
              controller.close();
            },
          }),
          headers: new Headers(cached.headers),
          status: cached.status,
        };
      }
    }

    this.logger.debug(
      `Proxying ${isVideo ? 'video' : 'image'} (Cache MISS): ${bucket}/${path}`,
    );

    const headers: Record<string, string> = {};
    if (options.acceptHeader) {
      headers['Accept'] = options.acceptHeader;
    }
    if (options.rangeHeader) {
      headers['Range'] = options.rangeHeader;
    }

    let response: Response;
    try {
      response = await fetch(url, { headers });
    } catch (error) {
      this.logger.error(
        `Failed to fetch media from Supabase: ${error.message}`,
        error.stack,
      );
      throw new BadGatewayException('Media upstream unavailable');
    }

    if (response.status === 404) {
      throw new NotFoundException(`Media not found: ${bucket}/${path}`);
    }

    // 206 Partial Content is valid for range requests
    if (!response.ok && response.status !== 206) {
      this.logger.error(
        `Supabase returned ${response.status} for ${bucket}/${path}`,
      );
      throw new BadGatewayException(
        `Media upstream error (${response.status})`,
      );
    }

    // Validate MIME type
    const contentType = response.headers.get('content-type') ?? '';
    if (
      !ALLOWED_MEDIA_PREFIXES.some((prefix) => contentType.startsWith(prefix))
    ) {
      this.logger.warn(
        `Blocked non-media content-type "${contentType}" for ${bucket}/${path}`,
      );
      throw new BadRequestException(
        'Requested resource is not an image or video',
      );
    }

    // Validate size — apply appropriate limit based on content type
    const contentLength = response.headers.get('content-length');
    const isVideoContent = contentType.startsWith('video/');
    const maxSize = isVideoContent ? MAX_VIDEO_SIZE : MAX_IMAGE_SIZE;

    if (contentLength && parseInt(contentLength, 10) > maxSize) {
      throw new BadRequestException(
        `${isVideoContent ? 'Video' : 'Image'} exceeds maximum size of ${maxSize / 1024 / 1024}MB`,
      );
    }

    // For images (non-video), cache the result as a Buffer
    if (!isVideoContent && response.status === 200) {
      try {
        const buffer = Buffer.from(await response.arrayBuffer());
        const responseHeaders: Record<string, string> = {};
        response.headers.forEach((value, key) => {
          // Only cache relevant headers to keep cache small
          if (
            [
              'content-type',
              'content-length',
              'etag',
              'last-modified',
            ].includes(key.toLowerCase())
          ) {
            responseHeaders[key] = value;
          }
        });

        await this.cacheManager.set(
          cacheKey,
          {
            body: buffer,
            headers: responseHeaders,
            status: response.status,
          },
          86400000, // 24h for images
        );

        return {
          body: new ReadableStream({
            start(controller: ReadableStreamDefaultController): void {
              controller.enqueue(buffer);
              controller.close();
            },
          }),
          headers: new Headers(responseHeaders),
          status: response.status,
        };
      } catch (cacheError) {
        this.logger.warn(`Failed to cache image: ${cacheError.message}`);
        // Fallback to streaming directly without cache
      }
    }

    return {
      body: response.body!,
      headers: response.headers,
      status: response.status,
    };
  }

  private buildUrl(
    bucket: string,
    path: string,
    options: MediaProxyOptions,
  ): string {
    const hasTransform = options.width || options.height;

    // Only use Supabase Render API for image files with transform params.
    if (hasTransform && this.isImageExtension(path)) {
      const params = new URLSearchParams();
      if (options.width) params.set('width', String(options.width));
      if (options.height) params.set('height', String(options.height));
      params.set('quality', String(options.quality ?? 80));

      if (options.resize) {
        params.set('resize', options.resize);
      }

      // High-end architectural optimization: Auto-detect AVIF/WebP support from headers
      let targetFormat = options.format ?? 'auto';
      if (targetFormat === 'auto' && options.acceptHeader) {
        if (options.acceptHeader.includes('image/avif')) {
          targetFormat = 'avif';
        } else if (options.acceptHeader.includes('image/webp')) {
          targetFormat = 'webp';
        }
      }

      if (targetFormat !== 'auto') {
        params.set('format', targetFormat);
      }

      return `${this.supabaseUrl}/storage/v1/render/image/public/${bucket}/${path}?${params.toString()}`;
    }

    return `${this.supabaseUrl}/storage/v1/object/public/${bucket}/${path}`;
  }

  private isImageExtension(path: string): boolean {
    const ext = path.substring(path.lastIndexOf('.')).toLowerCase();
    return IMAGE_EXTENSIONS.has(ext);
  }

  private isVideoExtension(path: string): boolean {
    const ext = path.substring(path.lastIndexOf('.')).toLowerCase();
    return VIDEO_EXTENSIONS.has(ext);
  }
}
