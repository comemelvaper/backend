import { Injectable, Logger } from '@nestjs/common';
import { SiteConfigService } from '../site-config/site-config.service';
import { CategoriesService } from '../categories/categories.service';
import { ProductsService } from '../products/products.service';
import { HomePageDto } from './dto/home-page.dto';

interface CacheEntry {
  data: HomePageDto;
  cachedAt: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes fresh
const STALE_TTL_MS = 15 * 60 * 1000; // 15 minutes max stale

@Injectable()
export class PagesService {
  private readonly logger = new Logger(PagesService.name);
  private cache: CacheEntry | null = null;
  private refreshPromise: Promise<HomePageDto> | null = null;

  constructor(
    private readonly siteConfigService: SiteConfigService,
    private readonly categoriesService: CategoriesService,
    private readonly productsService: ProductsService,
  ) {}

  async getHomePageData(): Promise<HomePageDto> {
    const now = Date.now();

    // 1. Fresh cache — return immediately
    if (this.cache && now - this.cache.cachedAt < CACHE_TTL_MS) {
      return this.cache.data;
    }

    // 2. Stale cache — return stale data, trigger background refresh
    if (this.cache && now - this.cache.cachedAt < STALE_TTL_MS) {
      this.triggerBackgroundRefresh();
      return this.cache.data;
    }

    // 3. No cache or expired beyond stale window — must fetch
    return this.fetchHomePageData();
  }

  private triggerBackgroundRefresh(): void {
    if (this.refreshPromise) return; // Already refreshing

    this.refreshPromise = this.fetchHomePageData()
      .catch((error: unknown) => {
        this.logger.error(
          `Background refresh failed: ${(error as Error).message}`,
        );
        return this.cache!.data; // Keep stale data on failure
      })
      .finally(() => {
        this.refreshPromise = null;
      });
  }

  private async fetchHomePageData(): Promise<HomePageDto> {
    try {
      this.logger.log('Fetching consolidated home page data');

      const [configs, categories, featured, bestsellers] = await Promise.all([
        this.siteConfigService.getAllConfig(),
        this.categoriesService.findAll(),
        this.productsService.getFeatured(8),
        this.productsService.getBestsellers(8),
      ]);

      // Transform configs array to a flat Record<string, string | null>
      const siteConfig: Record<string, string | null> = {};
      configs.forEach((item) => {
        siteConfig[item.key] = item.value;
      });

      const result: HomePageDto = {
        siteConfig,
        categories,
        featuredProducts: featured,
        bestsellers,
      };

      this.cache = { data: result, cachedAt: Date.now() };
      return result;
    } catch (error: unknown) {
      this.logger.error(
        `Error consolidating home page data: ${(error as Error).message}`,
      );
      throw error;
    }
  }
}
