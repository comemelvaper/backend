import { SetMetadata } from '@nestjs/common';
import type { OptimizableBucket } from '../image-profiles';

/**
 * Metadata key read by ImageOptimizationInterceptor via Reflector.get().
 * Changing this string is a BREAKING change for any already-decorated handler.
 */
export const IMAGE_BUCKET_KEY = 'image_bucket';

/**
 * Route-level decorator — tells ImageOptimizationInterceptor which
 * IMAGE_PROFILES entry to apply to uploaded buffers on this endpoint.
 *
 * Usage:
 *   @Post('client')
 *   @UseInterceptors(FileInterceptor('file'), ImageOptimizationInterceptor)
 *   @ImageBucket('client-designs')
 *   async uploadClientFile(@UploadedFile() file: Express.Multer.File) { ... }
 *
 * Without this decorator, the interceptor logs a warning and passes through unchanged.
 */
export const ImageBucket = (bucket: OptimizableBucket): MethodDecorator =>
  SetMetadata(IMAGE_BUCKET_KEY, bucket);
