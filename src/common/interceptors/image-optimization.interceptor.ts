import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Observable } from 'rxjs';
import { IMAGE_BUCKET_KEY } from '../decorators/image-bucket.decorator';
import {
  applyImageProfile,
  IMAGE_PROFILES,
  type ImageProfile,
  type OptimizableBucket,
} from '../image-profiles';

type Bucket = OptimizableBucket;

/**
 * Image Optimization Interceptor
 *
 * Runtime guarantee: every upload endpoint decorated with @ImageBucket(...)
 * writes webp-optimized buffers to Supabase Storage. Zero bypass.
 *
 * Behavior:
 *  - Reads target bucket via Reflector.get(IMAGE_BUCKET_KEY, handler).
 *  - Feature flag IMAGE_OPTIMIZATION_ENABLED (default "true") — setting to "false" at runtime
 *    (Railway env) turns this into a passthrough WITHOUT redeploy.
 *  - Processes `req.file` (FileInterceptor) AND `req.files` (FilesInterceptor, array or record shape).
 *  - Mutates buffer + mimetype + originalname in-place; downstream services see webp transparently.
 *  - On sharp failure: throws BadRequestException — no silent passthrough.
 *
 * Order: MUST run AFTER FileInterceptor / FilesInterceptor so multer has already parsed the buffer.
 */
@Injectable()
export class ImageOptimizationInterceptor implements NestInterceptor {
  constructor(
    @InjectPinoLogger(ImageOptimizationInterceptor.name)
    private readonly logger: PinoLogger,
    private readonly reflector: Reflector,
    private readonly configService: ConfigService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    // 1. Resolve target bucket via decorator metadata
    const bucket = this.reflector.get<Bucket>(IMAGE_BUCKET_KEY, context.getHandler());
    if (!bucket) {
      this.logger.warn('Handler without @ImageBucket() — passthrough (no optimization)');
      return next.handle();
    }

    // 2. Feature flag kill-switch (ConfigService reads env at runtime — no redeploy to toggle)
    const enabledRaw = this.configService.get<string>('IMAGE_OPTIMIZATION_ENABLED', 'true');
    if (enabledRaw === 'false') {
      this.logger.warn('IMAGE_OPTIMIZATION_ENABLED=false — passthrough (upload NOT optimized)');
      return next.handle();
    }

    // 3. Extract file(s) from request — handles both FileInterceptor (single) and FilesInterceptor (array/record)
    const req = context.switchToHttp().getRequest<{
      file?: Express.Multer.File;
      files?: Express.Multer.File[] | Record<string, Express.Multer.File[]>;
    }>();

    const files: Express.Multer.File[] = this.extractFiles(req);

    if (files.length === 0) {
      // No file on the request — nothing to optimize; let controller handle validation error
      return next.handle();
    }

    // 4. Apply profile to each file in-place
    const profile: ImageProfile = IMAGE_PROFILES[bucket];
    for (const file of files) {
      await this.optimizeFileInPlace(file, profile);
    }

    return next.handle();
  }

  private extractFiles(req: {
    file?: Express.Multer.File;
    files?: Express.Multer.File[] | Record<string, Express.Multer.File[]>;
  }): Express.Multer.File[] {
    if (req.files) {
      if (Array.isArray(req.files)) {
        return req.files;
      }
      return Object.values(req.files).flat();
    }
    if (req.file) {
      return [req.file];
    }
    return [];
  }

  private async optimizeFileInPlace(
    file: Express.Multer.File,
    profile: ImageProfile,
  ): Promise<void> {
    try {
      const { buffer, bytesIn, bytesOut } = await applyImageProfile(file.buffer, profile);

      const originalBasename = file.originalname.replace(/\.[^.]+$/, '');
      file.buffer = buffer;
      file.size = buffer.length;
      file.mimetype = 'image/webp';
      file.originalname = `${originalBasename}.webp`;

      const reduction = bytesIn > 0 ? ((1 - bytesOut / bytesIn) * 100).toFixed(1) : '0.0';
      this.logger.debug(
        `optimized ${file.originalname}: ${bytesIn}B → ${bytesOut}B (${reduction}% reduction)`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'unknown error';
      this.logger.warn(
        `sharp failed for ${file.originalname} (${file.mimetype}, ${file.size}B): ${message}`,
      );
      throw new BadRequestException(
        'Image format not supported for optimization. Please upload JPG, PNG or WebP.',
      );
    }
  }
}
