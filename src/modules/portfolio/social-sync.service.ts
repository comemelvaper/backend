import {
  Injectable,
  Logger,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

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
}

interface PuppeteerBrowser {
  newPage: () => Promise<PuppeteerPage>;
  close: () => Promise<void>;
}

@Injectable()
export class SocialSyncService {
  private readonly logger = new Logger(SocialSyncService.name);

  constructor(private readonly config: ConfigService) {}

  async syncInstagram(): Promise<SyncedPost[]> {
    this.logger.log('Starting Instagram sync with Puppeteer (stealth)...');

    const user = this.config.get<string>('INSTAGRAM_USERNAME');
    const pass = this.config.get<string>('INSTAGRAM_PASSWORD');

    if (!user || !pass) {
      throw new InternalServerErrorException(
        'Instagram credentials not configured. Set INSTAGRAM_USERNAME and INSTAGRAM_PASSWORD environment variables.',
      );
    }

    let browser: PuppeteerBrowser | undefined;
    try {
      browser = (await puppeteer.launch({
        headless: 'new',
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-blink-features=AutomationControlled',
        ],
      })) as PuppeteerBrowser;
      const page = await browser.newPage();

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
        .waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 })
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
      const posts = await page.evaluate((): SyncedPost[] => {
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

      this.logger.log(`Found ${posts.length} Instagram posts.`);
      return posts;
    } catch (error: unknown) {
      this.logger.error(
        `Failed to sync Instagram: ${(error as Error).message}`,
      );
      throw new InternalServerErrorException(
        'Error sincronizando Instagram. Verifique credenciales o protección antibot.',
      );
    } finally {
      if (browser) await browser.close();
    }
  }

  async syncTikTok(): Promise<SyncedPost[]> {
    this.logger.log('Starting TikTok sync with Puppeteer (stealth)...');

    const user = this.config.get<string>('TIKTOK_USERNAME');
    if (!user) {
      throw new InternalServerErrorException(
        'TikTok username not configured. Set TIKTOK_USERNAME environment variable.',
      );
    }

    let browser: PuppeteerBrowser | undefined;
    try {
      browser = (await puppeteer.launch({
        headless: 'new',
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-blink-features=AutomationControlled',
        ],
      })) as PuppeteerBrowser;
      const page = await browser.newPage();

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
      const posts = await page.evaluate((): SyncedPost[] => {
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

      this.logger.log(`Found ${posts.length} TikTok posts.`);
      return posts;
    } catch (error: unknown) {
      this.logger.error(`Failed to sync TikTok: ${(error as Error).message}`);
      throw new InternalServerErrorException(
        'Error sincronizando TikTok. Revisar protección antibot.',
      );
    } finally {
      if (browser) await browser.close();
    }
  }
}
