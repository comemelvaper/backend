import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { DbPortfolioItem } from '../../common/interfaces/database.interfaces';
import type {
  PaginationDto,
  PaginatedResponse,
} from '../../common/dto/pagination.dto';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const PORTFOLIO_CACHE_KEY = 'portfolio:published';
const PORTFOLIO_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

@Injectable()
export class PortfolioService {
  private readonly logger = new Logger(PortfolioService.name);
  private readonly cache = new Map<string, CacheEntry<unknown>>();

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private readonly SELECT_FIELDS =
    'id, title, description, image_url, category, source, media_type, display_order, published, created_at, updated_at';

  private invalidateCache(): void {
    this.cache.delete(PORTFOLIO_CACHE_KEY);
  }

  /**
   * Public: published items ordered by display_order. Cached for 10 minutes.
   */
  async findPublished(): Promise<DbPortfolioItem[]> {
    const hit = this.cache.get(PORTFOLIO_CACHE_KEY);
    if (hit && hit.expiresAt > Date.now()) return hit.data as DbPortfolioItem[];

    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('portfolio_items')
      .select(this.SELECT_FIELDS)
      .eq('published', true)
      .order('display_order', { ascending: true })
      .limit(200);

    if (error) {
      this.logger.error(`Error fetching portfolio: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al cargar el portfolio. Intentá de nuevo.',
      );
    }

    const result = (data ?? []) as DbPortfolioItem[];
    this.cache.set(PORTFOLIO_CACHE_KEY, {
      data: result,
      expiresAt: Date.now() + PORTFOLIO_CACHE_TTL_MS,
    });
    return result;
  }

  /**
   * Admin: all items, paginated.
   */
  async findAll(
    pagination: PaginationDto,
  ): Promise<PaginatedResponse<DbPortfolioItem>> {
    const client = this.supabaseService.getAdminClient();
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { count } = await client
      .from('portfolio_items')
      .select('id', { count: 'exact', head: true });

    const { data, error } = await client
      .from('portfolio_items')
      .select(this.SELECT_FIELDS)
      .order('display_order', { ascending: true })
      .range(from, to);

    if (error) {
      this.logger.error(`Error fetching portfolio: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al cargar el portfolio. Intentá de nuevo.',
      );
    }

    const total = count ?? 0;
    return {
      data: (data ?? []) as DbPortfolioItem[],
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Admin: create portfolio item.
   */
  async create(item: Partial<DbPortfolioItem>): Promise<DbPortfolioItem> {
    if (!item.title) {
      throw new BadRequestException('El título es obligatorio');
    }
    if (!item.image_url) {
      throw new BadRequestException('La imagen es obligatoria');
    }

    const client = this.supabaseService.getAdminClient();

    // Verificación de duplicados para evitar basura en DB
    const { data: existing } = await client
      .from('portfolio_items')
      .select('id')
      .or(`title.eq."${item.title}",image_url.eq."${item.image_url}"`)
      .limit(1);

    if (existing && existing.length > 0) {
      throw new BadRequestException(
        'Ya existe un elemento en el portfolio con ese título o imagen',
      );
    }

    const { data, error } = await client
      .from('portfolio_items')
      .insert({
        title: item.title,
        description: item.description ?? null,
        image_url: item.image_url,
        category: item.category ?? null,
        display_order: item.display_order ?? 0,
        published: item.published ?? false,
      })
      .select(this.SELECT_FIELDS)
      .single();

    if (error) {
      this.logger.error(`Error creating portfolio item: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al crear el elemento del portfolio. Intentá de nuevo.',
      );
    }
    this.invalidateCache();
    this.eventEmitter.emit('portfolio.mutated', {
      action: 'create',
      id: (data as DbPortfolioItem).id,
    });
    return data as DbPortfolioItem;
  }

  /**
   * Admin: update portfolio item.
   */
  async update(
    id: string,
    item: Partial<DbPortfolioItem>,
  ): Promise<DbPortfolioItem> {
    const client = this.supabaseService.getAdminClient();
    const { data, error } = await client
      .from('portfolio_items')
      .update(item)
      .eq('id', id)
      .select(this.SELECT_FIELDS)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error updating portfolio item: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al actualizar el elemento del portfolio. Intentá de nuevo.',
      );
    }
    if (!data)
      throw new NotFoundException('El elemento del portfolio no existe');
    this.invalidateCache();
    this.eventEmitter.emit('portfolio.mutated', {
      action: 'update',
      id: (data as DbPortfolioItem).id,
    });
    return data as DbPortfolioItem;
  }

  /**
   * Admin: delete portfolio item.
   */
  async remove(id: string): Promise<void> {
    const client = this.supabaseService.getAdminClient();
    const { error } = await client
      .from('portfolio_items')
      .delete()
      .eq('id', id);
    if (error) {
      this.logger.error(`Error deleting portfolio item: ${error.message}`);
      throw new InternalServerErrorException(
        'Error al eliminar el elemento del portfolio. Intentá de nuevo.',
      );
    }
    this.invalidateCache();
    this.eventEmitter.emit('portfolio.mutated', { action: 'delete', id });
  }

  /** Patterns that identify transient Instagram/Facebook CDN URLs */
  private readonly CDN_URL_PATTERNS = [
    'cdninstagram',
    'scontent-',
    'scontent.',
    'fbcdn.net',
  ];

  private isCdnUrl(url: string): boolean {
    return this.CDN_URL_PATTERNS.some((pattern) => url.includes(pattern));
  }

  /**
   * Admin: save synced items (deduplicating by URL).
   *
   * When called from the social sync pipeline (fromSync = true), CDN URL
   * rejection is intentionally skipped: SocialSyncService already attempted
   * re-upload with browser headers, and any remaining CDN URLs are conscious
   * fallbacks — better to save them now than drop every item.
   *
   * The CDN guard still applies to MANUAL admin uploads (fromSync = false,
   * the default) to prevent transient URLs from entering the DB via the UI.
   */
  async saveSyncedItems(
    items: Array<{
      title: string;
      description: string;
      image_url: string;
      source: 'instagram' | 'tiktok';
      media_type?: 'photo' | 'video';
    }>,
    fromSync = false,
  ): Promise<number> {
    if (!items || items.length === 0) {
      this.logger.warn(
        '[saveSyncedItems] Called with 0 items — nothing to save.',
      );
      return 0;
    }

    const client = this.supabaseService.getAdminClient();
    const source = items[0]?.source ?? 'unknown';

    this.logger.log(
      `[saveSyncedItems] Received ${items.length} items from source="${source}".`,
    );

    // ── CDN guard ─────────────────────────────────────────────────────────────
    const guardedItems = items.filter((item) => {
      if (!fromSync && this.isCdnUrl(item.image_url)) {
        this.logger.warn(
          `Rejected CDN URL for item "${item.title}" — image was not successfully uploaded to Supabase Storage: ${item.image_url}`,
        );
        return false;
      }
      if (fromSync && this.isCdnUrl(item.image_url)) {
        this.logger.warn(
          `Saving item "${item.title}" with CDN fallback URL — Supabase Storage upload failed, URL may expire: ${item.image_url}`,
        );
      }
      return true;
    });

    this.logger.log(
      `[saveSyncedItems] After CDN guard: ${guardedItems.length}/${items.length} items remain.`,
    );

    if (guardedItems.length === 0) return 0;

    // ── Bulk deduplication — single DB query instead of N queries ─────────────
    const incomingUrls = guardedItems.map((i) => i.image_url);

    const { data: existingRows } = await client
      .from('portfolio_items')
      .select('image_url, title')
      .eq('source', source)
      .in('image_url', incomingUrls);

    const existingUrls = new Set(
      (existingRows ?? []).map((r: { image_url: string }) => r.image_url),
    );

    const newItems = guardedItems.filter(
      (item) => !existingUrls.has(item.image_url),
    );

    this.logger.log(
      `[saveSyncedItems] Deduplication: ${existingUrls.size} already in DB, ${newItems.length} new items to insert.`,
    );

    if (newItems.length === 0) {
      this.logger.log(
        '[saveSyncedItems] All items already exist — nothing to insert.',
      );
      return 0;
    }

    // ── Insert new items ──────────────────────────────────────────────────────
    let addedCount = 0;
    for (const item of newItems) {
      const { error } = await client.from('portfolio_items').insert({
        title: item.title,
        description: item.description,
        image_url: item.image_url,
        source: item.source,
        media_type: item.media_type ?? 'photo',
        category: null, // category is reserved for product categories only
        published: true,
        display_order: 0,
      });

      if (!error) {
        addedCount++;
      } else {
        this.logger.warn(
          `Failed to insert synced item "${item.title}" (${item.image_url}): ${error.message}`,
        );
      }
    }

    this.logger.log(
      `[saveSyncedItems] Done. Inserted ${addedCount}/${newItems.length} new items for source="${source}".`,
    );

    return addedCount;
  }
}
