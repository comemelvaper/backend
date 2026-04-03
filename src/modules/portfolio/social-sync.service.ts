import { Injectable, Logger, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../../common/supabase/supabase.service';

// Puppeteer kept for TikTok sync only — Instagram now uses Graph API
// eslint-disable-next-line @typescript-eslint/no-require-imports
const puppeteer = require('puppeteer-extra');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

export interface InstagramUnavailableResult {
  unavailable: true;
  code: 'INSTAGRAM_UNAVAILABLE' | 'INSTAGRAM_COOLDOWN';
  message: string;
}

export interface SyncedPost {
  title: string;
  description: string;
  image_url: string;
  source: 'instagram' | 'tiktok';
}

export interface InstagramTokenRefreshResult {
  access_token: string;
  token_type: string;
  expires_in: number;
}

/** Shape of a single item returned by the Instagram Graph API media endpoint */
interface InstagramMediaItem {
  id: string;
  media_type: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';
  media_url: string | undefined;
  thumbnail_url: string | undefined;
  caption: string | undefined;
  timestamp: string;
}

interface InstagramMediaResponse {
  data: InstagramMediaItem[];
  error?: { code: number; message: string; type: string };
}

interface InstagramTokenRefreshResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  error?: { code: number; message: string };
}

interface ScrapedImageElement {
  alt: string;
  src: string;
}

interface PuppeteerPage {
  goto: (url: string, options?: Record<string, unknown>) => Promise<void>;
  click: (selector: string) => Promise<void>;
  waitForSelector: (
    selector: string,
    options?: Record<string, unknown>,
  ) => Promise<void>;
  waitForNavigation: (options?: Record<string, unknown>) => Promise<void>;
  type: (
    selector: string,
    text: string,
    options?: Record<string, unknown>,
  ) => Promise<void>;
  evaluate: <T>(fn: () => T) => Promise<T>;
  close: () => Promise<void>;
}

interface PuppeteerBrowser {
  newPage: () => Promise<PuppeteerPage>;
  close: () => Promise<void>;
}

const STORAGE_BUCKET = 'product-images';
const STORAGE_PREFIX = 'portfolio';

@Injectable()
export class SocialSyncService {
  private readonly logger = new Logger(SocialSyncService.name);
  private syncLock = false;

  constructor(
    private readonly config: ConfigService,
    private readonly supabaseService: SupabaseService,
  ) {}

  /**
   * Downloads a CDN image and uploads it to Supabase Storage.
   * Returns the permanent public URL, or null if the image cannot be fetched or stored.
   * NEVER returns the original CDN URL — those expire and must not reach the DB.
   */
  private async uploadImageToStorage(
    cdnUrl: string,
    source: 'instagram' | 'tiktok',
    index: number,
  ): Promise<string | null> {
    try {
      const response = await fetch(cdnUrl);
      if (!response.ok) {
        this.logger.warn(
          `Could not download image from ${cdnUrl}: HTTP ${response.status} — skipping post`,
        );
        return null;
      }

      const contentType = response.headers.get('content-type') ?? 'image/jpeg';
      const ext = contentType.includes('png')
        ? 'png'
        : contentType.includes('webp')
          ? 'webp'
          : 'jpg';
      const fileName = `${source}_${Date.now()}_${index}.${ext}`;
      const storagePath = `${STORAGE_PREFIX}/${fileName}`;

      const imageBuffer = Buffer.from(await response.arrayBuffer());

      const client = this.supabaseService.getAdminClient();
      const { error } = await client.storage
        .from(STORAGE_BUCKET)
        .upload(storagePath, imageBuffer, {
          contentType,
          upsert: false,
        });

      if (error) {
        this.logger.warn(
          `Failed to upload image to storage (${storagePath}): ${error.message} — skipping post`,
        );
        return null;
      }

      const {
        data: { publicUrl },
      } = client.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);

      this.logger.log(`Uploaded ${cdnUrl} → ${publicUrl}`);
      return publicUrl;
    } catch (err: unknown) {
      this.logger.warn(
        `Image upload error for ${cdnUrl}: ${(err as Error).message} — skipping post`,
      );
      return null;
    }
  }

  async syncInstagram(): Promise<SyncedPost[] | InstagramUnavailableResult> {
    if (this.syncLock) throw new ConflictException('Sync already in progress');

    const token = this.config.get<string>('INSTAGRAM_ACCESS_TOKEN');

    if (!token) {
      this.logger.warn(
        'Instagram sync skipped: INSTAGRAM_ACCESS_TOKEN not configured. ' +
          'Generate a long-lived token at https://developers.facebook.com/docs/instagram-basic-display-api/guides/long-lived-access-tokens ' +
          'and set it as INSTAGRAM_ACCESS_TOKEN in your environment variables.',
      );
      return {
        unavailable: true,
        code: 'INSTAGRAM_UNAVAILABLE',
        message:
          'Instagram no configurado. Generá un token de larga duración en Meta Developers y configurá ' +
          'INSTAGRAM_ACCESS_TOKEN en las variables de entorno.',
      };
    }

    this.syncLock = true;
    this.logger.log('Starting Instagram sync via Graph API...');

    try {
      const apiUrl =
        `https://graph.instagram.com/me/media` +
        `?fields=id,media_type,media_url,thumbnail_url,caption,timestamp` +
        `&access_token=${token}` +
        `&limit=50`;

      const response = await fetch(apiUrl);
      const data = (await response.json()) as InstagramMediaResponse;

      if (data.error) {
        // Error code 190 = token expired / invalid
        if (data.error.code === 190) {
          this.logger.warn(
            'Instagram access token expired (error 190). ' +
              'Refresh it via the admin panel endpoint POST /portfolio/instagram/refresh-token, ' +
              'or manually at https://developers.facebook.com/tools/explorer.',
          );
          return {
            unavailable: true,
            code: 'INSTAGRAM_UNAVAILABLE',
            message:
              'El token de Instagram expiró. Refrescalo desde el panel de administración o en Meta Developers.',
          };
        }

        this.logger.warn(
          `Instagram Graph API error ${data.error.code}: ${data.error.message}`,
        );
        return {
          unavailable: true,
          code: 'INSTAGRAM_UNAVAILABLE',
          message: `Error de la API de Instagram: ${data.error.message}`,
        };
      }

      // Keep only IMAGE and CAROUSEL_ALBUM — skip VIDEO entries that lack a thumbnail
      const mediaItems = data.data.filter((item) => {
        if (item.media_type === 'VIDEO') return !!item.thumbnail_url;
        return item.media_type === 'IMAGE' || item.media_type === 'CAROUSEL_ALBUM';
      });

      this.logger.log(
        `Found ${mediaItems.length} Instagram media items. Uploading images to Supabase Storage...`,
      );

      const uploadResults = await Promise.all(
        mediaItems.map(async (item, index) => {
          const sourceUrl =
            item.media_type === 'VIDEO' ? item.thumbnail_url! : item.media_url!;

          const permanentUrl = await this.uploadImageToStorage(
            sourceUrl,
            'instagram',
            index,
          );
          if (!permanentUrl) return null;

          const post: SyncedPost = {
            title: 'Post de Instagram',
            description: item.caption?.slice(0, 280) ?? 'Post en Instagram',
            image_url: permanentUrl,
            source: 'instagram',
          };
          return post;
        }),
      );

      const posts = uploadResults.filter((p): p is SyncedPost => p !== null);

      this.logger.log(
        `${posts.length}/${mediaItems.length} Instagram posts successfully stored in Supabase Storage.`,
      );

      return posts;
    } catch (error: unknown) {
      this.logger.warn(
        `Instagram Graph API sync failed: ${(error as Error).message}`,
      );
      return {
        unavailable: true,
        code: 'INSTAGRAM_UNAVAILABLE',
        message:
          'Instagram sync temporalmente no disponible. Las fotos del portfolio se mantienen del último sync exitoso.',
      };
    } finally {
      this.syncLock = false;
    }
  }

  /**
   * Refreshes a long-lived Instagram access token.
   * Long-lived tokens expire after 60 days; they can be refreshed any time
   * while still valid. Call this from the admin panel before expiry.
   *
   * @returns New token details or throws on failure.
   */
  async refreshInstagramToken(): Promise<InstagramTokenRefreshResult> {
    const token = this.config.get<string>('INSTAGRAM_ACCESS_TOKEN');

    if (!token) {
      throw new Error(
        'INSTAGRAM_ACCESS_TOKEN is not configured — nothing to refresh.',
      );
    }

    const url =
      `https://graph.instagram.com/refresh_access_token` +
      `?grant_type=ig_refresh_token` +
      `&access_token=${token}`;

    const response = await fetch(url);
    const data = (await response.json()) as InstagramTokenRefreshResponse;

    if (data.error) {
      throw new Error(
        `Token refresh failed (code ${data.error.code}): ${data.error.message}`,
      );
    }

    this.logger.log(
      `Instagram token refreshed successfully. New token expires in ${data.expires_in}s ` +
        `(~${Math.round(data.expires_in / 86400)} days).`,
    );

    return {
      access_token: data.access_token,
      token_type: data.token_type,
      expires_in: data.expires_in,
    };
  }

  async syncTikTok(): Promise<SyncedPost[]> {
    this.logger.log('Starting TikTok sync with Puppeteer (stealth)...');

    const user = this.config.get<string>('TIKTOK_USERNAME');
    if (!user) {
      this.logger.warn('TikTok sync skipped: TIKTOK_USERNAME not configured.');
      return [];
    }

    let browser: PuppeteerBrowser | undefined;
    let page: PuppeteerPage | undefined;
    try {
      browser = (await puppeteer.launch({
        headless: 'new',
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-blink-features=AutomationControlled',
        ],
      })) as PuppeteerBrowser;
      page = await browser.newPage();

      // TikTok login is heavily protected via slide captchas.
      // We rely on public profile scraping instead, extracting cover images directly.
      await page.goto(`https://www.tiktok.com/@${user}`, {
        waitUntil: 'networkidle2',
      });

      // Handle cookie wall if it pops up
      try {
        await page.evaluate((): void => {
          const cookieBtn = Array.from(
            document.querySelectorAll('button'),
          ).find(
            (b) =>
              b.textContent?.toLowerCase().includes('accept') ||
              b.textContent?.toLowerCase().includes('aceptar'),
          ) as HTMLButtonElement | undefined;
          if (cookieBtn) cookieBtn.click();
        });
      } catch (_ignored) {
        // No cookie wall present — continue
      }

      // Wait for video links/thumbnails to appear
      await page.waitForSelector('a[href*="/video/"] img', { timeout: 15000 });

      // Extract latest videos
      const rawPosts = await page.evaluate((): SyncedPost[] => {
        const links = Array.from(
          document.querySelectorAll('a[href*="/video/"]'),
        ) as HTMLAnchorElement[];
        const results: SyncedPost[] = [];

        for (const link of links) {
          const img = link.querySelector('img') as ScrapedImageElement | null;
          if (img && img.src && !img.src.includes('data:image')) {
            results.push({
              title: 'Video en TikTok',
              description: img.alt || 'Nuevo video de TikTok',
              image_url: img.src,
              source: 'tiktok' as const,
            });
          }
        }
        return results.slice(0, 12);
      });

      this.logger.log(
        `Found ${rawPosts.length} TikTok posts. Uploading images to Supabase Storage...`,
      );

      // Upload each CDN image to permanent storage; discard posts whose upload fails
      const uploadResults = await Promise.all(
        rawPosts.map(async (post, index) => {
          const permanentUrl = await this.uploadImageToStorage(
            post.image_url,
            'tiktok',
            index,
          );
          if (!permanentUrl) return null;
          return { ...post, image_url: permanentUrl } satisfies SyncedPost;
        }),
      );

      const posts = uploadResults.filter((p): p is SyncedPost => p !== null);

      this.logger.log(
        `${posts.length}/${rawPosts.length} TikTok posts successfully stored in Supabase Storage.`,
      );

      return posts;
    } catch (error: unknown) {
      this.logger.warn(
        `TikTok sync blocked (antibot/network): ${(error as Error).message}. Returning empty result.`,
      );
      return [];
    } finally {
      if (page) await page.close().catch(() => undefined);
      if (browser) await browser.close();
    }
  }
}
