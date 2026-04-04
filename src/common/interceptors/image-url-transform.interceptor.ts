import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

const MAX_DEPTH = 10;

/**
 * Image URL Transform Interceptor
 *
 * Strips Supabase Storage URL prefixes from all string values in API responses,
 * converting them to relative `{bucket}/{path}` format so the frontend can route
 * them through the backend image proxy.
 *
 * Patterns transformed:
 *   - /storage/v1/object/public/{bucket}/{path} → {bucket}/{path}
 *   - /storage/v1/render/image/public/{bucket}/{path}?params → {bucket}/{path}
 *
 * Skipped:
 *   - Non-Supabase URLs (left as-is)
 *   - PDF URLs (.pdf extension — downloaded directly, not proxied)
 *   - null/undefined/non-string values
 *
 * Note: The /images/:bucket/* proxy controller uses @Res() which bypasses
 * interceptors automatically, so no exclusion is needed.
 */
@Injectable()
export class ImageUrlTransformInterceptor implements NestInterceptor {
  private readonly logger = new Logger(ImageUrlTransformInterceptor.name);
  private readonly supabaseObjectPrefix: string;
  private readonly supabaseRenderPrefix: string;

  constructor(configService: ConfigService) {
    const supabaseUrl = configService.getOrThrow<string>('SUPABASE_URL');
    this.supabaseObjectPrefix = `${supabaseUrl}/storage/v1/object/public/`;
    this.supabaseRenderPrefix = `${supabaseUrl}/storage/v1/render/image/public/`;
  }

  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next.handle().pipe(map((data) => this.transformUrls(data, 0)));
  }

  private transformUrls(value: unknown, depth: number): unknown {
    if (depth > MAX_DEPTH || value === null || value === undefined) {
      return value;
    }

    if (typeof value === 'string') {
      return this.transformUrl(value);
    }

    if (Array.isArray(value)) {
      return value.map((item) => this.transformUrls(item, depth + 1));
    }

    if (typeof value === 'object') {
      const result: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(
        value as Record<string, unknown>,
      )) {
        result[key] = this.transformUrls(val, depth + 1);
      }
      return result;
    }

    return value;
  }

  private transformUrl(url: string): string {
    // Only transform Supabase storage URLs
    const isObjectUrl = url.startsWith(this.supabaseObjectPrefix);
    const isRenderUrl = url.startsWith(this.supabaseRenderPrefix);

    if (!isObjectUrl && !isRenderUrl) {
      return url;
    }

    const prefix = isRenderUrl
      ? this.supabaseRenderPrefix
      : this.supabaseObjectPrefix;
    const relativePath = url.slice(prefix.length);

    // Strip query params (render URLs often have transformation params)
    const pathWithoutQuery = relativePath.split('?')[0];

    // Skip PDFs — they are downloaded directly, not proxied through the image endpoint
    if (pathWithoutQuery.endsWith('.pdf')) {
      return url;
    }

    return pathWithoutQuery;
  }
}
