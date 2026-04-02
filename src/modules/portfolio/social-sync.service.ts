import { Injectable, Logger, ConflictException } from '@nestjs/common';

export interface InstagramUnavailableResult {
  unavailable: true;
  code: 'INSTAGRAM_UNAVAILABLE' | 'INSTAGRAM_COOLDOWN';
  message: string;
}
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../../common/supabase/supabase.service';

// Require the stealth plugin to avoid anti-bot detections
// eslint-disable-next-line @typescript-eslint/no-require-imports
const puppeteer = require('puppeteer-extra');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

export interface SyncedPost {
  title: string;
  description: string;
  image_url: string;
  source: 'instagram' | 'tiktok';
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
  private lastInstagramBlockedAt: Date | null = null;
  private readonly COOLDOWN_MS = 60 * 60 * 1000; // 1 hour

  private isInCooldown(): boolean {
    if (!this.lastInstagramBlockedAt) return false;
    return (
      Date.now() - this.lastInstagramBlockedAt.getTime() < this.COOLDOWN_MS
    );
  }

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
    if (this.isInCooldown()) {
      const remaining = Math.ceil(
        (this.COOLDOWN_MS -
          (Date.now() - this.lastInstagramBlockedAt!.getTime())) /
          60000,
      );
      this.logger.warn(
        `Instagram sync skipped — cooldown active (${remaining} min remaining).`,
      );
      return {
        unavailable: true,
        code: 'INSTAGRAM_COOLDOWN',
        message: `Instagram sync en cooldown. Reintentando automáticamente en ${remaining} minutos.`,
      };
    }

    if (this.syncLock) throw new ConflictException('Sync already in progress');
    this.syncLock = true;

    this.logger.log('Starting Instagram sync with Puppeteer (stealth)...');

    const user = this.config.get<string>('INSTAGRAM_USERNAME');
    const pass = this.config.get<string>('INSTAGRAM_PASSWORD');

    if (!user || !pass) {
      this.syncLock = false;
      this.logger.warn(
        'Instagram sync skipped: INSTAGRAM_USERNAME or INSTAGRAM_PASSWORD not configured.',
      );
      return {
        unavailable: true,
        code: 'INSTAGRAM_UNAVAILABLE' as const,
        message:
          'Instagram no configurado. Configure las credenciales en las variables de entorno.',
      };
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

      // Navigate to login
      await page.goto('https://www.instagram.com/accounts/login/', {
        waitUntil: 'networkidle2',
      });

      // Add human-like delay before interacting
      await new Promise((r) =>
        setTimeout(r, 2000 + Math.floor(Math.random() * 1000)),
      );

      // Handle optional cookie popup if it exists
      try {
        await page.click('button._a9--._ap36._a9_0');
        await new Promise((r) => setTimeout(r, 500));
      } catch (_ignored) {
        // No cookie banner present — continue
      }

      // Login
      await page.waitForSelector('input[name="username"]', { timeout: 15000 });
      await page.type('input[name="username"]', user, {
        delay: 80 + Math.floor(Math.random() * 50),
      });
      await new Promise((r) =>
        setTimeout(r, 300 + Math.floor(Math.random() * 300)),
      );
      await page.type('input[name="password"]', pass, {
        delay: 80 + Math.floor(Math.random() * 50),
      });
      await new Promise((r) =>
        setTimeout(r, 500 + Math.floor(Math.random() * 300)),
      );
      await page.click('button[type="submit"]');

      // Wait for login to complete
      await page
        .waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 })
        .catch(() => {
          /* navigation may not fire on challenge screens */
        });
      await new Promise((r) =>
        setTimeout(r, 3000 + Math.floor(Math.random() * 1000)),
      );

      // Go directly to the profile
      await page.goto(`https://www.instagram.com/${user}/`, {
        waitUntil: 'networkidle2',
      });
      await page.waitForSelector('article img', { timeout: 15000 });

      // Extract latest 12 posts from DOM
      const rawPosts = await page.evaluate((): SyncedPost[] => {
        const imgs = Array.from(
          document.querySelectorAll('article img'),
        ) as HTMLImageElement[];
        return imgs.slice(0, 12).map((img) => ({
          title: 'Post de Instagram',
          description: img.alt || 'Post en Instagram',
          image_url: img.src,
          source: 'instagram' as const,
        }));
      });

      this.logger.log(
        `Found ${rawPosts.length} Instagram posts. Uploading images to Supabase Storage...`,
      );

      // Upload each CDN image to permanent storage; discard posts whose upload fails
      const uploadResults = await Promise.all(
        rawPosts.map(async (post, index) => {
          const permanentUrl = await this.uploadImageToStorage(
            post.image_url,
            'instagram',
            index,
          );
          if (!permanentUrl) return null;
          return { ...post, image_url: permanentUrl } satisfies SyncedPost;
        }),
      );

      const posts = uploadResults.filter((p): p is SyncedPost => p !== null);

      this.logger.log(
        `${posts.length}/${rawPosts.length} Instagram posts successfully stored in Supabase Storage.`,
      );

      return posts;
    } catch (error: unknown) {
      this.lastInstagramBlockedAt = new Date();
      this.logger.warn(
        `Instagram sync blocked (antibot/login wall): ${(error as Error).message}. Cooldown activated for 1 hour.`,
      );
      return {
        unavailable: true,
        code: 'INSTAGRAM_UNAVAILABLE',
        message:
          'Instagram sync temporalmente no disponible (protección antibot activa). Las fotos del portfolio se mantienen del último sync exitoso.',
      };
    } finally {
      if (page) await page.close().catch(() => undefined);
      if (browser) await browser.close();
      this.syncLock = false;
    }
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
