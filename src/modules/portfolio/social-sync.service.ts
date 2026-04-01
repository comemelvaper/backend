import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// Require the stealth plugin to avoid anti-bot detections
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

export interface SyncedPost {
  title: string;
  description: string;
  image_url: string;
  source: 'instagram' | 'tiktok';
}

@Injectable()
export class SocialSyncService {
  private readonly logger = new Logger(SocialSyncService.name);

  constructor(private readonly config: ConfigService) {}

  async syncInstagram(): Promise<SyncedPost[]> {
    this.logger.log('Starting Instagram sync with Puppeteer (stealth)...');
    
    // Credentials provided by user
    const user = this.config.get<string>('INSTAGRAM_USER') || 'martasubliarte';
    const pass = this.config.get<string>('INSTAGRAM_PASS') || 'martita18';

    let browser;
    try {
      browser = await puppeteer.launch({ 
        headless: 'new', 
        args: ['--no-sandbox', '--disable-setuid-sandbox'] 
      });
      const page = await browser.newPage();
      
      // Navigate to login
      await page.goto('https://www.instagram.com/accounts/login/', { waitUntil: 'networkidle2' });
      
      // Handle optional cookie popup if it exists
      try {
        await page.click('button._a9--._ap36._a9_0'); // Common 'Accept cookies' class
      } catch (e) {
        // Ignore if no cookie banner
      }

      // Login
      await page.waitForSelector('input[name="username"]', { timeout: 15000 });
      await page.type('input[name="username"]', user, { delay: 50 });
      await page.type('input[name="password"]', pass, { delay: 50 });
      await page.click('button[type="submit"]');
      
      // Wait for login to complete (either nav or wait)
      await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(3000); // Wait for auth state to settle

      // Go directly to the profile
      await page.goto(`https://www.instagram.com/${user}/`, { waitUntil: 'networkidle2' });
      await page.waitForSelector('article img', { timeout: 15000 });
      
      // Extract latest 12 posts from DOM
      const posts = await page.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll('article img'));
        return imgs.slice(0, 12).map((img: any) => ({
          title: 'Post de Instagram',
          description: img.alt || 'Post en Instagram',
          image_url: img.src,
          source: 'instagram' as const
        }));
      });
      
      this.logger.log(`Found ${posts.length} Instagram posts.`);
      return posts;
    } catch (error: any) {
      this.logger.error(`Failed to sync Instagram: ${error.message}`);
      throw new InternalServerErrorException('Error sincronizando Instagram. Verifique credenciales o protección antibot.');
    } finally {
      if (browser) await browser.close();
    }
  }

  async syncTikTok(): Promise<SyncedPost[]> {
    this.logger.log('Starting TikTok sync with Puppeteer (stealth)...');
    const user = this.config.get<string>('TIKTOK_USER') || 'Martasubliarte';

    let browser;
    try {
      browser = await puppeteer.launch({ 
        headless: 'new', 
        args: ['--no-sandbox', '--disable-setuid-sandbox'] 
      });
      const page = await browser.newPage();
      
      // Notice: TikTok login is heavily protected via slide captchas.
      // We rely on public profile scraping for TikTok instead of login, 
      // extracting cover images directly.
      await page.goto(`https://www.tiktok.com/@${user}`, { waitUntil: 'networkidle2' });
      
      // Handle cookie wall if it pops up
      try {
        await page.evaluate(() => {
          const cookieBtn = Array.from(document.querySelectorAll('button')).find(
            b => b.textContent?.toLowerCase().includes('accept') || b.textContent?.toLowerCase().includes('aceptar')
          );
          if (cookieBtn) cookieBtn.click();
        });
      } catch (e) {}

      // Wait for video links/thumbnails to appear
      await page.waitForSelector('a[href*="/video/"] img', { timeout: 15000 });

      // Extract latest videos
      const posts = await page.evaluate(() => {
        const links = Array.from(document.querySelectorAll('a[href*="/video/"]'));
        const results: any[] = [];
        
        for (const link of links) {
          const img = link.querySelector('img');
          if (img && img.src && !img.src.includes('data:image')) {
            results.push({
              title: 'Video en TikTok',
              description: img.alt || 'Nuevo video de TikTok',
              image_url: img.src,
              source: 'tiktok' as const
            });
          }
        }
        return results.slice(0, 12);
      });

      this.logger.log(`Found ${posts.length} TikTok posts.`);
      return posts;
    } catch (error: any) {
      this.logger.error(`Failed to sync TikTok: ${error.message}`);
      throw new InternalServerErrorException('Error sincronizando TikTok. Revisar protección antibot.');
    } finally {
      if (browser) await browser.close();
    }
  }
}

