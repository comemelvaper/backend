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
import { SupabaseService } from '../../common/supabase/supabase.service';

export const ALLOWED_BUCKETS = [
  'product-images',
  'marta-assets',
  'review-photos',
  'client-designs',
  'budgets',
] as const;

/** Buckets with public read — served via Supabase CDN redirect, not proxied */
export const PUBLIC_BUCKETS = new Set<AllowedBucket>([
  'product-images',
  'review-photos',
]);

export type AllowedBucket = (typeof ALLOWED_BUCKETS)[number];

const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_SIZE = 200 * 1024 * 1024; // 200 MB
const SIGNED_URL_EXPIRES_IN = 3600; // 1 hour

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

  /** Singleflight map: coalesces concurrent image requests for the same cache key */
  private readonly inflightRequests = new Map<
    string,
    Promise<MediaProxyResult>
  >();

  constructor(
    private readonly configService: ConfigService,
    private readonly supabaseService: SupabaseService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {}

  /**
   * Returns a direct Supabase CDN URL for public buckets, or null for private ones.
   * The controller issues a 302 redirect so no image data flows through Railway.
   */
  getPublicRedirectUrl(
    bucket: AllowedBucket,
    path: string,
    options: MediaProxyOptions,
  ): string | null {
    if (!PUBLIC_BUCKETS.has(bucket)) return null;

    const supabaseUrl = this.configService.get<string>('SUPABASE_URL')!;
    const hasTransform =
      (options.width || options.height) && this.isImageExtension(path);

    if (hasTransform) {
      const params = new URLSearchParams();
      if (options.width) params.set('width', String(options.width));
      if (options.height) params.set('height', String(options.height));
      params.set('quality', String(options.quality ?? 80));
      if (options.resize) params.set('resize', options.resize ?? 'cover');
      return `${supabaseUrl}/storage/v1/render/image/public/${bucket}/${path}?${params}`;
    }

    return `${supabaseUrl}/storage/v1/object/public/${bucket}/${path}`;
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
    const isVideo = this.isVideoExtension(path);
    const cacheKey = `media:${bucket}:${path}:${JSON.stringify(options)}`;

    // 0. Check negative cache FIRST — prevents hammering Supabase for missing files
    const negativeCached = await this.cacheManager.get<{ notFound: boolean }>(
      cacheKey,
    );
    if (negativeCached?.notFound === true) {
      this.logger.debug(`Negative cache HIT (404): ${bucket}/${path}`);
      throw new NotFoundException(`Media not found: ${bucket}/${path}`);
    }

    // 1. Positive cache for images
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

    // 2. Singleflight: coalesce concurrent IMAGE requests for the same key
    //    Videos are excluded — their streams can only be consumed once.
    if (!isVideo) {
      const inflight = this.inflightRequests.get(cacheKey);
      if (inflight) {
        this.logger.debug(`Singleflight HIT for: ${bucket}/${path}`);
        // Wait for the in-flight fetch to complete (it will populate the cache),
        // then read a *fresh* stream from the cache. Returning the same
        // MediaProxyResult would share a single ReadableStream across concurrent
        // callers — the second consumer would crash with "ReadableStream is locked".
        await inflight;
        const singleflightCached = await this.cacheManager.get<{
          body: Buffer;
          headers: Record<string, string>;
          status: number;
        }>(cacheKey);
        if (singleflightCached) {
          return {
            body: new ReadableStream({
              start(controller: ReadableStreamDefaultController): void {
                controller.enqueue(singleflightCached.body);
                controller.close();
              },
            }),
            headers: new Headers(singleflightCached.headers),
            status: singleflightCached.status,
          };
        }
        // Fallback: inflight failed or cache wasn't populated — re-fetch independently
        this.logger.warn(
          `Singleflight resolved but cache miss for ${bucket}/${path} — re-fetching`,
        );
      }

      const fetchPromise = this.fetchAndCache(
        bucket,
        path,
        options,
        cacheKey,
        isVideo,
      );
      this.inflightRequests.set(cacheKey, fetchPromise);

      try {
        return await fetchPromise;
      } finally {
        this.inflightRequests.delete(cacheKey);
      }
    }

    // For videos, fetch directly (no singleflight — streams can't be shared)
    return this.fetchAndCache(bucket, path, options, cacheKey, isVideo);
  }

  /**
   * Fetches media from Supabase Storage, validates response, and caches images.
   * Extracted from getMediaStream to support singleflight coalescing.
   */
  private async fetchAndCache(
    bucket: string,
    path: string,
    options: MediaProxyOptions,
    cacheKey: string,
    isVideo: boolean,
  ): Promise<MediaProxyResult> {
    // Generate Signed URL (Architecture: Private Buckets)
    const url = await this.getSignedUrl(bucket, path, options);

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

    // Cache negative result for 404 only. 400 can be transient (Supabase image
    // transform not ready yet for freshly uploaded images) — caching it would
    // block the image for 5 minutes after a race-condition on first request.
    if (response.status === 404) {
      await this.cacheManager.set(
        cacheKey,
        { notFound: true },
        300_000, // 5 min TTL
      );
      throw new NotFoundException(`Media not found: ${bucket}/${path}`);
    }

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

    const contentLength = response.headers.get('content-length');
    const isVideoContent = contentType.startsWith('video/');
    const maxSize = isVideoContent ? MAX_VIDEO_SIZE : MAX_IMAGE_SIZE;

    if (contentLength && parseInt(contentLength, 10) > maxSize) {
      throw new BadRequestException(
        `${isVideoContent ? 'Video' : 'Image'} exceeds maximum size of ${maxSize / 1024 / 1024}MB`,
      );
    }

    // Cache images and return buffer-based stream (safe for singleflight sharing)
    if (!isVideoContent && response.status === 200) {
      try {
        const buffer = Buffer.from(await response.arrayBuffer());
        const responseHeaders: Record<string, string> = {};
        response.headers.forEach((value, key) => {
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
          86400000, // 24h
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
      }
    }

    return {
      body: response.body!,
      headers: response.headers,
      status: response.status,
    };
  }

  private async getSignedUrl(
    bucket: string,
    path: string,
    options: MediaProxyOptions,
  ): Promise<string> {
    const adminClient = this.supabaseService.getAdminClient();
    const hasTransform =
      (options.width || options.height) && this.isImageExtension(path);

    if (hasTransform) {
      const transform: Record<string, unknown> = {
        width: options.width,
        height: options.height,
        quality: options.quality ?? 80,
        resize: options.resize ?? 'cover',
      };

      let targetFormat = options.format ?? 'auto';
      if (targetFormat === 'auto' && options.acceptHeader) {
        if (options.acceptHeader.includes('image/avif')) {
          targetFormat = 'avif';
        } else if (options.acceptHeader.includes('image/webp')) {
          targetFormat = 'webp';
        }
      }
      if (targetFormat !== 'auto') {
        transform.format = targetFormat;
      }

      const { data, error } = await adminClient.storage
        .from(bucket)
        .createSignedUrl(path, SIGNED_URL_EXPIRES_IN, { transform });

      if (error) {
        this.logger.error(
          `Error generating signed transform URL: ${error.message}`,
        );
        throw new BadGatewayException('Storage service error');
      }
      return data.signedUrl;
    }

    // Standard Signed URL for raw objects (videos or non-transformed images)
    const { data, error } = await adminClient.storage
      .from(bucket)
      .createSignedUrl(path, SIGNED_URL_EXPIRES_IN);

    if (error) {
      this.logger.error(`Error generating signed URL: ${error.message}`);
      throw new BadGatewayException('Storage service error');
    }
    return data.signedUrl;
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
