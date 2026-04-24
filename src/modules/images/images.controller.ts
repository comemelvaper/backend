import { Controller, Get, Query, Param, Res, Headers, Logger } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Readable } from 'stream';
import { ImagesService } from './images.service';

@ApiTags('Images')
@Controller('images')
@SkipThrottle()
export class ImagesController {
  private readonly logger = new Logger(ImagesController.name);

  constructor(private readonly imagesService: ImagesService) {}

  @Get(':bucket/*path')
  @ApiOperation({
    summary: 'Proxy and optionally transform a Supabase image or video',
  })
  @ApiParam({ name: 'bucket', description: 'Storage bucket name' })
  @ApiQuery({ name: 'w', required: false, description: 'Width in pixels' })
  @ApiQuery({ name: 'h', required: false, description: 'Height in pixels' })
  @ApiQuery({
    name: 'q',
    required: false,
    description: 'Quality (1-100)',
  })
  @ApiQuery({
    name: 'f',
    required: false,
    enum: ['webp', 'avif', 'auto'],
    description: 'Output format',
  })
  @ApiQuery({
    name: 'resize',
    required: false,
    enum: ['cover', 'contain', 'fill'],
    description: 'Resize mode',
  })
  async getMedia(
    @Param('bucket') bucket: string,
    @Param('path') path: string | string[],
    @Query('w') w?: string,
    @Query('h') h?: string,
    @Query('q') q?: string,
    @Query('f') f?: 'webp' | 'avif' | 'auto',
    @Query('resize') resize?: 'cover' | 'contain' | 'fill',
    @Headers('accept') acceptHeader?: string,
    @Headers('if-none-match') ifNoneMatch?: string,
    @Headers('range') rangeHeader?: string,
    @Headers('origin') origin?: string,
    @Res() res?: Response,
  ): Promise<void> {
    // path-to-regexp v8 returns *path as an array of segments — join them
    const rawPath = Array.isArray(path) ? path.join('/') : path;
    const sanitizedPath = rawPath.startsWith('/') ? rawPath.slice(1) : rawPath;

    // Validate inputs
    this.imagesService.validateBucket(bucket);
    this.imagesService.validatePath(sanitizedPath);

    const width = w ? parseInt(w, 10) : undefined;
    const height = h ? parseInt(h, 10) : undefined;
    const quality = q ? parseInt(q, 10) : undefined;

    if (width !== undefined && (isNaN(width) || width < 1 || width > 4096)) {
      res!.status(400).json({ message: 'Width must be between 1 and 4096' });
      return;
    }
    if (height !== undefined && (isNaN(height) || height < 1 || height > 4096)) {
      res!.status(400).json({ message: 'Height must be between 1 and 4096' });
      return;
    }
    if (quality !== undefined && (isNaN(quality) || quality < 1 || quality > 100)) {
      res!.status(400).json({ message: 'Quality must be between 1 and 100' });
      return;
    }

    // Public buckets: redirect to Supabase CDN — no data flows through Railway
    const publicUrl = this.imagesService.getPublicRedirectUrl(
      bucket as import('./images.service').AllowedBucket,
      sanitizedPath,
      { width, height, quality, format: f ?? 'auto', resize, acceptHeader },
    );
    if (publicUrl) {
      res!.redirect(302, publicUrl);
      return;
    }

    const result = await this.imagesService.getMediaStream(bucket, sanitizedPath, {
      width,
      height,
      quality,
      format: f ?? 'auto',
      resize,
      acceptHeader,
      rangeHeader,
    });

    // Conditional request: ETag match → 304
    const etag = result.headers.get('etag');
    if (ifNoneMatch && etag && ifNoneMatch === etag) {
      res!.status(304).end();
      return;
    }

    const contentType = result.headers.get('content-type') ?? '';
    const isVideo = contentType.startsWith('video/');

    // Set cache headers — videos get shorter TTL (larger, updated more often)
    if (isVideo) {
      res!.set('Cache-Control', 'public, max-age=86400, s-maxage=604800');
      res!.set('Content-Disposition', 'inline');
    } else {
      res!.set('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    }

    res!.set('Vary', 'Accept, Origin');
    res!.set('Accept-Ranges', 'bytes');
    // Allow cross-origin loading — frontend (Vercel) and backend (Railway) are different origins.
    // Echo the Origin header only when it matches an allowed CORS origin. Avoids wildcard exposure
    // while preserving the CDN-like use case (public, no credentials).
    res!.set('Cross-Origin-Resource-Policy', 'cross-origin');
    const allowedOrigins: string[] = process.env.CORS_ORIGINS?.split(',').map((o) => o.trim()) ?? [
      'https://martasubliarte.com',
      'https://www.martasubliarte.com',
      'https://marta-presupuestos.vercel.app',
      'http://localhost:4200',
      'http://localhost:5173',
    ];
    if (origin && allowedOrigins.includes(origin)) {
      res!.set('Access-Control-Allow-Origin', origin);
    }

    if (contentType) res!.set('Content-Type', contentType);

    const contentLength = result.headers.get('content-length');
    if (contentLength) res!.set('Content-Length', contentLength);

    if (etag) res!.set('ETag', etag);

    // Handle 206 Partial Content — forward range headers from Supabase
    if (result.status === 206) {
      const contentRange = result.headers.get('content-range');
      if (contentRange) res!.set('Content-Range', contentRange);

      res!.status(206);
    }

    // Stream the response body — convert Web ReadableStream to Node Readable
    // result.body is a ReadableStream from fetch (Web API)
    const nodeStream = Readable.fromWeb(result.body as import('stream/web').ReadableStream);
    nodeStream.pipe(res!);
  }
}
