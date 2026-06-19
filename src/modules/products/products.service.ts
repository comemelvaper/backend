import {
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { DbProduct } from '../../common/interfaces/database.interfaces';
import type { PaginatedResponse } from '../../common/dto/pagination.dto';
import { ProductFilterDto } from './dto/product-filter.dto';

@Injectable()
export class ProductsService {
  /**
   * Local snapshot of the cache version for the current process.
   * Initialised lazily on first use. Kept in sync with Supabase app_config
   * so multiple Railway instances share the same version counter.
   */
  private localCacheVersion: number | null = null;

  constructor(
    @InjectPinoLogger(ProductsService.name)
    private readonly logger: PinoLogger,
    private readonly supabaseService: SupabaseService,
    private readonly notificationsService: NotificationsService,
    private readonly eventEmitter: EventEmitter2,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  async findAll(): Promise<DbProduct[]> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('products')
      .select(
        'id, name, slug, description, price, category, images, stock, is_bestseller, tags, created_at, updated_at',
      )
      .order('created_at', { ascending: false });
    if (error) {
      throw new InternalServerErrorException('Error al cargar los productos. Intentá de nuevo.');
    }
    return data as DbProduct[];
  }

  async findAllPaginated(
    filter: ProductFilterDto,
    options: { bypassCache?: boolean } = {},
  ): Promise<PaginatedResponse<DbProduct>> {
    const version = await this.getCacheVersion();
    const cacheKey = `products:list:v${version}:${JSON.stringify(filter)}`;

    if (!options.bypassCache) {
      const cached = await this.cacheManager.get<PaginatedResponse<DbProduct>>(cacheKey);
      if (cached) return cached;
    }

    const result = await this.fetchPaginatedFromDb(filter);

    if (!options.bypassCache) {
      await this.cacheManager.set(cacheKey, result, 300_000); // 5 min
    }

    return result;
  }

  /**
   * Reads the shared cache version from Supabase app_config.
   * Falls back to local counter if the DB query fails (e.g. during cold start).
   */
  private async getCacheVersion(): Promise<number> {
    try {
      const { data } = await this.supabaseService
        .getAdminClient()
        .from('app_config')
        .select('value')
        .eq('key', 'cache_version')
        .single();

      const version = Number((data as { value: number } | null)?.value ?? 0);
      this.localCacheVersion = version;
      return version;
    } catch {
      // Fallback to local value if DB is unreachable
      return this.localCacheVersion ?? 0;
    }
  }

  private async fetchPaginatedFromDb(
    filter: ProductFilterDto,
  ): Promise<PaginatedResponse<DbProduct>> {
    const client = this.supabaseService.getAdminClient();
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    // No review join — only scalar product columns.
    // Review aggregates are fetched separately via product_stats view (one query).
    let query = client
      .from('products')
      .select(
        'id, name, slug, description, price, category, images, stock, is_bestseller, tags, created_at, updated_at',
        { count: 'exact' },
      );

    // Aplicar Filtro por Categoría
    if (filter.category && filter.category !== 'all') {
      query = query.eq('category', filter.category);
    }

    // Aplicar Filtro por Búsqueda (nombre)
    // Searching description too produces false positives for short queries
    // (e.g. "ta" matches "artesanal" in dozens of descriptions).
    if (filter.search) {
      query = query.ilike('name', `%${filter.search}%`);
    }

    // Occasion filter — same tags array
    if (filter.occasion) {
      query = query.contains('tags', [filter.occasion]);
    }

    // Budget filter — price range
    if (filter.budget) {
      if (filter.budget === '0-30') {
        query = query.gte('price', 0).lte('price', 30);
      } else if (filter.budget === '30-60') {
        query = query.gte('price', 30).lte('price', 60);
      } else if (filter.budget === '60+') {
        query = query.gte('price', 60);
      }
    }

    // Ordenamiento y Rango
    const { data, error, count } = await query
      .order(filter.sortBy ?? 'created_at', {
        ascending: filter.sortOrder === 'asc',
      })
      .range(from, to);

    if (error) {
      throw new InternalServerErrorException('Error al cargar los productos. Intentá de nuevo.');
    }

    const products = (data as DbProduct[]) ?? [];
    const statsMap = await this.fetchProductStatsMap(products.map((p) => p.id));

    const total = count ?? 0;
    return {
      data: products.map((p) => this.mergeStats(p, statsMap)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getBestsellers(limit = 6): Promise<DbProduct[]> {
    const cacheKey = `products:bestsellers:${limit}`;
    const cached = await this.cacheManager.get<DbProduct[]>(cacheKey);
    if (cached) return cached;

    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('products')
      .select(
        'id, name, slug, description, price, category, images, stock, is_bestseller, tags, created_at, updated_at',
      )
      .eq('is_bestseller', true)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      throw new InternalServerErrorException('Error al cargar los más vendidos. Intentá de nuevo.');
    }

    const products = (data as DbProduct[]) ?? [];
    const statsMap = await this.fetchProductStatsMap(products.map((p) => p.id));
    const result = products.map((p) => this.mergeStats(p, statsMap));

    await this.cacheManager.set(cacheKey, result, 300_000);
    return result;
  }

  async getFeatured(limit = 6): Promise<DbProduct[]> {
    const cacheKey = `products:featured:${limit}`;
    const cached = await this.cacheManager.get<DbProduct[]>(cacheKey);
    if (cached) return cached;

    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('products')
      .select(
        'id, name, slug, description, price, category, images, stock, is_bestseller, featured, tags, created_at, updated_at',
      )
      .eq('featured', true)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      this.logger.error(`Error loading featured products: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al cargar los productos destacados. Intentá de nuevo.',
      );
    }

    const products = (data as DbProduct[]) ?? [];
    const statsMap = await this.fetchProductStatsMap(products.map((p) => p.id));
    const result = products.map((p) => this.mergeStats(p, statsMap));

    await this.cacheManager.set(cacheKey, result, 300_000);
    return result;
  }

  async setBestseller(id: string, isBestseller: boolean): Promise<DbProduct> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('products')
      .update({ is_bestseller: isBestseller })
      .eq('id', id)
      .select(
        'id, name, slug, description, price, category, images, stock, is_bestseller, tags, created_at, updated_at',
      )
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(
        'Error al actualizar el estado de bestseller. Intentá de nuevo.',
      );
    }
    if (!data) {
      throw new NotFoundException('El producto que buscás no existe o fue eliminado');
    }

    // Invalidate bestsellers cache for all limit variants
    for (const limit of [3, 6, 8, 10, 12, 20]) {
      await this.cacheManager.del(`products:bestsellers:${limit}`);
    }

    this.eventEmitter.emit('products.mutated', {
      action: 'update',
      id: (data as DbProduct).id,
    });
    return data as DbProduct;
  }

  async findOne(id: string): Promise<DbProduct> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('products')
      .select(
        'id, name, slug, description, price, category, images, stock, is_bestseller, tags, created_at, updated_at',
      )
      .eq('id', id)
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException('Error al buscar el producto. Intentá de nuevo.');
    }
    if (!data) throw new NotFoundException('El producto que buscás no existe o fue eliminado');
    const statsMap = await this.fetchProductStatsMap([id]);
    return this.mergeStats(data as DbProduct, statsMap);
  }

  async findBySlug(slug: string): Promise<DbProduct> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('products')
      .select(
        'id, name, slug, description, price, category, images, stock, is_bestseller, tags, created_at, updated_at',
      )
      .eq('slug', slug)
      .limit(1)
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException('Error al buscar el producto. Intentá de nuevo.');
    }
    if (!data) throw new NotFoundException('El producto que buscás no existe o fue eliminado');
    const product = data as DbProduct;
    const statsMap = await this.fetchProductStatsMap([product.id]);
    return this.mergeStats(product, statsMap);
  }

  /**
   * Crea un nuevo producto.
   */
  async create(product: Partial<DbProduct>): Promise<DbProduct> {
    if (!product.name) {
      throw new BadRequestException('El nombre del producto es obligatorio');
    }
    // If no slug provided, generate from name
    if (!product.slug) {
      product.slug = this.generateSlug(product.name);
    }
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('products')
      .insert(product)
      .select(
        'id, name, slug, description, price, category, images, stock, is_bestseller, tags, created_at, updated_at',
      )
      .single();
    if (error) {
      if (error.code === '23505') {
        throw new BadRequestException(
          'Ya existe un producto con un nombre similar. Usá un nombre diferente.',
        );
      }
      throw new InternalServerErrorException('Error al crear el producto. Intentá de nuevo.');
    }

    // Notify newsletter subscribers about new product
    this.notifySubscribers((data as DbProduct).name, 'new_product').catch((e) =>
      this.logger.error(`Newsletter notification error: ${e}`),
    );

    await this.clearProductsCache();
    this.eventEmitter.emit('products.mutated', {
      action: 'create',
      id: (data as DbProduct).id,
    });
    return data as DbProduct;
  }

  /**
   * Actualiza un producto existente.
   * If price changed, notifies newsletter subscribers.
   */
  async update(id: string, product: Partial<DbProduct>): Promise<DbProduct> {
    const client = this.supabaseService.getAdminClient();

    // Fetch current price to detect price changes
    let oldPrice: number | null = null;
    if (product.price !== undefined) {
      const { data: existing } = await client
        .from('products')
        .select('price')
        .eq('id', id)
        .single();
      oldPrice = existing?.price ?? null;
    }

    // Whitelist only known updatable columns to prevent Supabase errors
    // from unknown or computed fields sent by the frontend.
    const allowedKeys = new Set([
      'name',
      'slug',
      'description',
      'price',
      'category',
      'images',
      'stock',
      'tags',
      'is_bestseller',
      'featured',
    ]);
    const updatePayload: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(product)) {
      if (allowedKeys.has(key)) {
        updatePayload[key] = value;
      } else if (!['id', 'created_at', 'updated_at'].includes(key)) {
        this.logger.warn(`Ignoring unknown column "${key}" in product update`);
      }
    }

    const { data, error } = await client
      .from('products')
      .update(updatePayload)
      .eq('id', id)
      .select(
        'id, name, slug, description, price, category, images, stock, is_bestseller, tags, created_at, updated_at',
      )
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException('Error al actualizar el producto. Intentá de nuevo.');
    }
    if (!data) throw new NotFoundException('El producto que buscás no existe o fue eliminado');

    // Notify subscribers if price changed
    if (oldPrice !== null && product.price !== undefined && oldPrice !== product.price) {
      this.notifySubscribers((data as DbProduct).name, 'price_change').catch((e) =>
        this.logger.error(`Newsletter notification error: ${e}`),
      );
    }

    await this.clearProductsCache();
    this.eventEmitter.emit('products.mutated', {
      action: 'update',
      id: (data as DbProduct).id,
    });
    return data as DbProduct;
  }

  /**
   * Elimina un producto.
   */
  async remove(id: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();

    const { data: existing, error: fetchError } = await client
      .from('products')
      .select('id')
      .eq('id', id)
      .maybeSingle();

    if (fetchError) {
      throw new InternalServerErrorException('Error al buscar el producto. Intentá de nuevo.');
    }
    if (!existing) {
      throw new NotFoundException('Producto no encontrado');
    }

    const { error } = await client.from('products').delete().eq('id', id);
    if (error) {
      throw new InternalServerErrorException('Error al eliminar el producto. Intentá de nuevo.');
    }
    await this.clearProductsCache();
    this.eventEmitter.emit('products.mutated', { action: 'delete', id });
  }

  /**
   * Notify active newsletter subscribers about product changes.
   */
  private async notifySubscribers(
    productName: string,
    changeType: 'price_change' | 'new_product',
  ): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    const { data: subscribers, error } = await client
      .from('newsletter_subscribers')
      .select('email, full_name')
      .eq('active', true);

    if (error || !subscribers) {
      this.logger.error(`Error fetching subscribers for notification: ${error?.message}`);
      return;
    }

    for (const subscriber of subscribers) {
      this.notificationsService
        .sendProductUpdateNotification(
          subscriber.email,
          subscriber.full_name ?? '',
          productName,
          changeType,
        )
        .catch((e) => this.logger.error(`Failed to notify ${subscriber.email}: ${e}`));
    }

    this.logger.info(
      `Queued ${changeType} notifications for ${subscribers.length} subscribers (product: ${productName})`,
    );
  }

  /**
   * Batch-fetches review aggregates from product_stats view for the given IDs.
   * Single query regardless of how many products are in the list — eliminates N+1.
   */
  private async fetchProductStatsMap(
    productIds: string[],
  ): Promise<Map<string, { avg_rating: number; review_count: number }>> {
    if (productIds.length === 0) return new Map();

    const client = this.supabaseService.getAdminClient();
    const { data } = await client
      .from('product_stats')
      .select('id, avg_rating, review_count')
      .in('id', productIds);

    const map = new Map<string, { avg_rating: number; review_count: number }>();
    for (const row of (data ?? []) as {
      id: string;
      avg_rating: number | null;
      review_count: number | null;
    }[]) {
      map.set(row.id, {
        avg_rating: row.avg_rating ?? 0,
        review_count: row.review_count ?? 0,
      });
    }
    return map;
  }

  /** Merges a product with its pre-fetched stats from product_stats view. */
  private mergeStats(
    product: DbProduct,
    statsMap: Map<string, { avg_rating: number; review_count: number }>,
  ): DbProduct {
    const stats = statsMap.get(product.id);
    return {
      ...product,
      avg_rating: stats?.avg_rating ?? 0,
      review_count: stats?.review_count ?? 0,
    };
  }

  private async clearProductsCache(): Promise<void> {
    // Increment shared version counter in Supabase — all Railway instances
    // will pick up the new version on the next request, making stale cache keys
    // orphaned and letting them expire naturally after their 5 min TTL.
    try {
      const currentVersion = await this.getCacheVersion();
      const nextVersion = currentVersion + 1;
      await this.supabaseService
        .getAdminClient()
        .from('app_config')
        .update({ value: nextVersion })
        .eq('key', 'cache_version');
      this.localCacheVersion = nextVersion;
    } catch (e) {
      // Non-fatal: stale cache will expire on its own after TTL
      this.logger.warn(`Failed to increment cache version in app_config: ${String(e)}`);
    }

    for (const limit of [3, 6, 8, 10, 12, 20]) {
      await this.cacheManager.del(`products:bestsellers:${limit}`);
    }
    await this.cacheManager.del('categories:all');
  }

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '');
  }
}
