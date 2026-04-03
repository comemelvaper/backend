import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';

const BASE_URL = 'https://www.martasubliarte.com';

interface SitemapUrl {
  loc: string;
  lastmod: string;
  changefreq: string;
  priority: string;
}

interface CategoryRow {
  slug: string;
  updated_at: string | null;
}

interface ProductRow {
  slug: string;
  category: string;
  updated_at: string | null;
}

interface BlogPostRow {
  slug: string;
  updated_at: string | null;
  published: boolean;
}

@Injectable()
export class SitemapService {
  private readonly logger = new Logger(SitemapService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  async generate(): Promise<string> {
    const today = new Date().toISOString().split('T')[0];

    const staticUrls: SitemapUrl[] = [
      {
        loc: `${BASE_URL}/`,
        lastmod: today,
        changefreq: 'weekly',
        priority: '1.0',
      },
      {
        loc: `${BASE_URL}/catalogo`,
        lastmod: today,
        changefreq: 'daily',
        priority: '0.9',
      },
      {
        loc: `${BASE_URL}/quote`,
        lastmod: today,
        changefreq: 'monthly',
        priority: '0.7',
      },
      {
        loc: `${BASE_URL}/eventos-especiales`,
        lastmod: today,
        changefreq: 'monthly',
        priority: '0.7',
      },
      {
        loc: `${BASE_URL}/blog`,
        lastmod: today,
        changefreq: 'weekly',
        priority: '0.8',
      },
      {
        loc: `${BASE_URL}/portfolio`,
        lastmod: today,
        changefreq: 'weekly',
        priority: '0.8',
      },
      {
        loc: `${BASE_URL}/about`,
        lastmod: today,
        changefreq: 'monthly',
        priority: '0.6',
      },
      {
        loc: `${BASE_URL}/encuentra-tu-regalo`,
        lastmod: today,
        changefreq: 'monthly',
        priority: '0.8',
      },
      {
        loc: `${BASE_URL}/descuentos`,
        lastmod: today,
        changefreq: 'weekly',
        priority: '0.7',
      },
      // Occasion landing pages
      {
        loc: `${BASE_URL}/ocasion/cumpleanos`,
        lastmod: today,
        changefreq: 'monthly',
        priority: '0.8',
      },
      {
        loc: `${BASE_URL}/ocasion/boda`,
        lastmod: today,
        changefreq: 'monthly',
        priority: '0.8',
      },
      {
        loc: `${BASE_URL}/ocasion/navidad`,
        lastmod: today,
        changefreq: 'monthly',
        priority: '0.8',
      },
      {
        loc: `${BASE_URL}/ocasion/san-valentin`,
        lastmod: today,
        changefreq: 'monthly',
        priority: '0.8',
      },
      {
        loc: `${BASE_URL}/ocasion/dia-madre`,
        lastmod: today,
        changefreq: 'monthly',
        priority: '0.8',
      },
      {
        loc: `${BASE_URL}/ocasion/dia-padre`,
        lastmod: today,
        changefreq: 'monthly',
        priority: '0.8',
      },
      {
        loc: `${BASE_URL}/ocasion/comunion`,
        lastmod: today,
        changefreq: 'monthly',
        priority: '0.8',
      },
    ];

    const [categoryUrls, productUrls, blogUrls] = await Promise.all([
      this.fetchCategoryUrls(today),
      this.fetchProductUrls(today),
      this.fetchBlogUrls(today),
    ]);

    const allUrls = [
      ...staticUrls,
      ...categoryUrls,
      ...productUrls,
      ...blogUrls,
    ];

    return this.buildXml(allUrls);
  }

  private async fetchCategoryUrls(fallbackDate: string): Promise<SitemapUrl[]> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('categories')
      .select('slug, updated_at')
      .order('slug', { ascending: true });

    if (error) {
      this.logger.error(
        `Error fetching categories for sitemap: ${error.message}`,
      );
      throw new InternalServerErrorException('Error generating sitemap');
    }

    return (data as CategoryRow[]).map((cat) => ({
      loc: `${BASE_URL}/categoria/${cat.slug}`,
      lastmod: cat.updated_at ? cat.updated_at.split('T')[0] : fallbackDate,
      changefreq: 'weekly',
      priority: '0.8',
    }));
  }

  private async fetchProductUrls(fallbackDate: string): Promise<SitemapUrl[]> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('products')
      .select('slug, category, updated_at')
      .not('slug', 'is', null)
      .not('category', 'is', null)
      .order('slug', { ascending: true });

    if (error) {
      this.logger.error(
        `Error fetching products for sitemap: ${error.message}`,
      );
      throw new InternalServerErrorException('Error generating sitemap');
    }

    return (data as ProductRow[]).map((product) => ({
      loc: `${BASE_URL}/categoria/${product.category}/producto/${product.slug}`,
      lastmod: product.updated_at
        ? product.updated_at.split('T')[0]
        : fallbackDate,
      changefreq: 'weekly',
      priority: '0.7',
    }));
  }

  private async fetchBlogUrls(fallbackDate: string): Promise<SitemapUrl[]> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('blog_posts')
      .select('slug, updated_at, published')
      .eq('published', true)
      .not('slug', 'is', null)
      .order('updated_at', { ascending: false });

    if (error) {
      this.logger.warn(
        `Error fetching blog posts for sitemap: ${error.message}`,
      );
      // Non-critical — return empty rather than throwing
      return [];
    }

    return (data as BlogPostRow[]).map((post) => ({
      loc: `${BASE_URL}/blog/${post.slug}`,
      lastmod: post.updated_at ? post.updated_at.split('T')[0] : fallbackDate,
      changefreq: 'monthly',
      priority: '0.7',
    }));
  }

  private buildXml(urls: SitemapUrl[]): string {
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>`;
  }
}
