import { Injectable, Logger } from '@nestjs/common';
import { SiteConfigService } from '../site-config/site-config.service';
import { CategoriesService } from '../categories/categories.service';
import { ProductsService } from '../products/products.service';
import { HomePageDto } from './dto/home-page.dto';

@Injectable()
export class PagesService {
  private readonly logger = new Logger(PagesService.name);

  constructor(
    private readonly siteConfigService: SiteConfigService,
    private readonly categoriesService: CategoriesService,
    private readonly productsService: ProductsService,
  ) {}

  async getHomePageData(): Promise<HomePageDto> {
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

      return {
        siteConfig,
        categories,
        featuredProducts: featured,
        bestsellers,
      };
    } catch (error: unknown) {
      this.logger.error(
        `Error consolidating home page data: ${(error as Error).message}`,
      );
      throw error;
    }
  }
}
