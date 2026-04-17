import sharp from 'sharp';

/**
 * Shared image optimization profiles — single source of truth for:
 *  - WS-1 bulk migration script (scripts/compress-media.mjs)
 *  - WS-2 runtime interceptor (ImageOptimizationInterceptor)
 *
 * Changing a profile here updates BOTH pipelines simultaneously.
 * See `adrii-docs/rules/image-optimization-policy.md` for rationale.
 */

export type OptimizableBucket =
  | 'product-images'
  | 'review-photos'
  | 'client-designs'
  | 'marta-assets';

export interface ImageProfile {
  /** px — mayor dimensión (width o height) antes de resize. */
  maxDimension: number;
  /** 1–100 — webp quality. */
  quality: number;
  /** Output format — webp in this milestone. */
  format: 'webp';
  /** Strip EXIF metadata (GPS, author, thumbnails). ICC sRGB preserved. */
  stripExif: true;
  /** sharp resize fit mode. 'inside' preserves aspect ratio without crop. */
  fit: 'inside' | 'cover';
  /** 1–6 — webp encoder effort (higher = smaller output, more CPU). */
  effort: number;
}

export const IMAGE_PROFILES: Record<OptimizableBucket, ImageProfile> = {
  'product-images': {
    maxDimension: 1920,
    quality: 85,
    format: 'webp',
    stripExif: true,
    fit: 'inside',
    effort: 5,
  },
  'review-photos': {
    maxDimension: 1600,
    quality: 80,
    format: 'webp',
    stripExif: true,
    fit: 'inside',
    effort: 5,
  },
  'client-designs': {
    maxDimension: 2400,
    quality: 85,
    format: 'webp',
    stripExif: true,
    fit: 'inside',
    effort: 5,
  },
  'marta-assets': {
    maxDimension: 1920,
    quality: 85,
    format: 'webp',
    stripExif: true,
    fit: 'inside',
    effort: 5,
  },
};

export interface ApplyImageProfileResult {
  buffer: Buffer;
  bytesIn: number;
  bytesOut: number;
  width: number;
  height: number;
}

/**
 * Apply the given image profile to the buffer using sharp.
 *
 * Pipeline:
 *   1. rotate() — auto-orient via EXIF BEFORE stripping metadata.
 *   2. resize() — fit:'inside' + withoutEnlargement:true (never upscale).
 *   3. webp({ quality, effort }) — output format.
 *   4. withMetadata({ orientation: undefined }) — strip EXIF, preserve ICC sRGB.
 *
 * Errors from sharp (corrupt input, unsupported format) are re-thrown unchanged.
 * Callers (interceptor) wrap them into BadRequestException; scripts record them in audit JSON.
 */
export async function applyImageProfile(
  input: Buffer,
  profile: ImageProfile,
): Promise<ApplyImageProfileResult> {
  const bytesIn = input.length;

  const { data, info } = await sharp(input)
    .rotate()
    .resize(profile.maxDimension, profile.maxDimension, {
      fit: profile.fit,
      withoutEnlargement: true,
    })
    .webp({ quality: profile.quality, effort: profile.effort })
    .withMetadata({ orientation: undefined })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: data,
    bytesIn,
    bytesOut: data.length,
    width: info.width,
    height: info.height,
  };
}
