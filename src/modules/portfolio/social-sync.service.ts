import { Injectable, Logger, ConflictException } from '@nestjs/common';
import { SupabaseService } from '../../common/supabase/supabase.service';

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

// ── Instagram internal API response shapes ────────────────────────────────────

interface IgEdge {
  node: {
    __typename: string;
    shortcode: string;
    display_url: string;
    edge_sidecar_to_children?: { edges: { node: { display_url: string } }[] };
    edge_media_to_caption: { edges: { node: { text: string } }[] };
  };
}

interface IgProfileResponse {
  data?: {
    user?: {
      edge_owner_to_timeline_media?: {
        edges: IgEdge[];
      };
    };
  };
}

// ── TikTok universal rehydration data shape ───────────────────────────────────

interface TtVideoItem {
  id?: string;
  desc?: string;
  video?: { cover?: string; originCover?: string };
  music?: { coverMedium?: string };
}

// ── Constants ─────────────────────────────────────────────────────────────────

const STORAGE_BUCKET = 'product-images';
const STORAGE_PREFIX = 'portfolio';

const IG_USERNAME = 'martasubliarte';
const TT_USERNAME = 'martasubliarte';

// Instagram internal web API — works for public profiles without auth
const IG_API_URL = `https://www.instagram.com/api/v1/users/web_profile_info/?username=${IG_USERNAME}`;
const IG_APP_ID = '936619743392459';

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

@Injectable()
export class SocialSyncService {
  private readonly logger = new Logger(SocialSyncService.name);
  private syncLock = false;

  constructor(private readonly supabaseService: SupabaseService) {}

  // ── Private helpers ───────────────────────────────────────────────────────

  /**
   * Downloads a CDN image and uploads it to Supabase Storage.
   * Falls back to the original CDN URL on error so the sync never drops items.
   */
  private async uploadImageToStorage(
    cdnUrl: string,
    source: 'instagram' | 'tiktok',
    index: number,
  ): Promise<string> {
    try {
      const response = await fetch(cdnUrl, {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          Referer:
            source === 'instagram'
              ? 'https://www.instagram.com/'
              : 'https://www.tiktok.com/',
        },
      });

      if (!response.ok) {
        this.logger.warn(
          `Could not download image ${cdnUrl}: HTTP ${response.status} — using CDN fallback`,
        );
        return cdnUrl;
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
        .upload(storagePath, imageBuffer, { contentType, upsert: false });

      if (error) {
        this.logger.warn(
          `Storage upload failed (${storagePath}): ${error.message} — using CDN fallback`,
        );
        return cdnUrl;
      }

      const {
        data: { publicUrl },
      } = client.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);

      this.logger.log(`Uploaded ${source}[${index}] → ${publicUrl}`);
      return publicUrl;
    } catch (err: unknown) {
      this.logger.warn(
        `Image upload error: ${(err as Error).message} — using CDN fallback`,
      );
      return cdnUrl;
    }
  }

  // ── Public sync methods ───────────────────────────────────────────────────

  async syncInstagram(): Promise<SyncedPost[] | InstagramUnavailableResult> {
    if (this.syncLock) throw new ConflictException('Sync already in progress');

    this.syncLock = true;
    this.logger.log(`Starting Instagram sync (direct scrape) for @${IG_USERNAME}...`);

    try {
      const response = await fetch(IG_API_URL, {
        headers: {
          'x-ig-app-id': IG_APP_ID,
          'User-Agent': BROWSER_UA,
          Accept: '*/*',
          'Accept-Language': 'es-ES,es;q=0.9',
          Referer: 'https://www.instagram.com/',
          Origin: 'https://www.instagram.com',
          'X-Requested-With': 'XMLHttpRequest',
        },
      });

      if (!response.ok) {
        this.logger.warn(
          `Instagram API returned HTTP ${response.status} — sync unavailable`,
        );
        return {
          unavailable: true,
          code: 'INSTAGRAM_UNAVAILABLE',
          message: `Instagram no disponible temporalmente (HTTP ${response.status}). Las fotos del último sync se mantienen.`,
        };
      }

      const data = (await response.json()) as IgProfileResponse;
      const edges =
        data.data?.user?.edge_owner_to_timeline_media?.edges ?? [];

      this.logger.log(`[Instagram Sync] ${edges.length} raw posts received.`);

      // Filter to image/sidecar posts only
      const imageEdges = edges.filter((e) => {
        const type = e.node.__typename ?? 'GraphImage';
        return type === 'GraphImage' || type === 'GraphSidecar';
      });

      this.logger.log(
        `[Instagram Sync] ${imageEdges.length}/${edges.length} image/sidecar posts after filter.`,
      );

      const posts = await Promise.all(
        imageEdges.map(async (edge, index) => {
          // For sidecars take the first child image; for single images use display_url
          const cdnUrl =
            edge.node.edge_sidecar_to_children?.edges?.[0]?.node.display_url ??
            edge.node.display_url;

          const imageUrl = await this.uploadImageToStorage(cdnUrl, 'instagram', index);
          const caption =
            edge.node.edge_media_to_caption.edges?.[0]?.node?.text ?? '';

          return {
            title: caption.slice(0, 80).trim() || 'Post de Instagram',
            description: caption.slice(0, 300),
            image_url: imageUrl,
            source: 'instagram' as const,
          } satisfies SyncedPost;
        }),
      );

      this.logger.log(`[Instagram Sync] ${posts.length} posts ready to save.`);
      return posts;
    } catch (error: unknown) {
      this.logger.warn(
        `Instagram sync failed: ${(error as Error).message}`,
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
   * No longer applicable — kept for backward-compat with controller import.
   */
  async refreshInstagramToken(): Promise<InstagramTokenRefreshResult> {
    throw new Error(
      'Instagram token refresh is no longer applicable. Sync now uses direct scraping.',
    );
  }

  async syncTikTok(): Promise<SyncedPost[]> {
    this.logger.log(
      `Starting TikTok sync (profile page parse) for @${TT_USERNAME}...`,
    );

    try {
      // Fetch TikTok public profile page — video data is embedded as JSON
      const response = await fetch(`https://www.tiktok.com/@${TT_USERNAME}`, {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
          'Accept-Encoding': 'gzip, deflate, br',
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'none',
          'Upgrade-Insecure-Requests': '1',
        },
      });

      if (!response.ok) {
        this.logger.warn(
          `TikTok profile page returned HTTP ${response.status} — skipping TikTok sync.`,
        );
        return [];
      }

      const html = await response.text();

      // TikTok embeds all page data inside a <script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"> tag
      const scriptMatch = html.match(
        /<script\s+id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*type="application\/json"[^>]*>([^<]+)<\/script>/,
      );

      if (!scriptMatch?.[1]) {
        this.logger.warn(
          '[TikTok Sync] __UNIVERSAL_DATA_FOR_REHYDRATION__ not found in page HTML — structure may have changed.',
        );
        return [];
      }

      const universal = JSON.parse(scriptMatch[1]) as Record<string, unknown>;

      // Navigate to the ItemModule which holds the video list
      const defaultScope = universal['__DEFAULT_SCOPE__'] as
        | Record<string, unknown>
        | undefined;

      const itemModule =
        (defaultScope?.['webapp.user-detail'] as Record<string, unknown>)
          ?.itemList ??
        ((defaultScope?.['webapp.video-detail'] as Record<string, unknown>)
          ?.itemInfo as Record<string, unknown>)?.itemStruct ??
        null;

      let videoItems: TtVideoItem[] = [];

      if (Array.isArray(itemModule)) {
        videoItems = itemModule as TtVideoItem[];
      } else if (itemModule && typeof itemModule === 'object') {
        videoItems = [itemModule as TtVideoItem];
      }

      if (videoItems.length === 0) {
        // Fallback: look for ItemModule map (older structure)
        const itemModuleMap = defaultScope?.['ItemModule'] as
          | Record<string, TtVideoItem>
          | undefined;
        if (itemModuleMap) {
          videoItems = Object.values(itemModuleMap);
        }
      }

      this.logger.log(
        `[TikTok Sync] ${videoItems.length} video items found in page data.`,
      );

      const withCovers = videoItems.filter((item) => {
        const cover =
          item.video?.cover ??
          item.video?.originCover ??
          item.music?.coverMedium ??
          '';
        return cover.startsWith('https://');
      });

      this.logger.log(
        `[TikTok Sync] ${withCovers.length}/${videoItems.length} items have a valid cover URL.`,
      );

      const posts = await Promise.all(
        withCovers.map(async (item, index) => {
          const cdnUrl = (item.video?.cover ??
            item.video?.originCover ??
            item.music?.coverMedium)!;

          const imageUrl = await this.uploadImageToStorage(
            cdnUrl,
            'tiktok',
            index,
          );

          const caption = item.desc ?? '';
          return {
            title: caption.slice(0, 80).trim() || 'Video en TikTok',
            description: caption.slice(0, 300),
            image_url: imageUrl,
            source: 'tiktok' as const,
          } satisfies SyncedPost;
        }),
      );

      this.logger.log(
        `[TikTok Sync] ${posts.length} posts ready to save.`,
      );

      return posts;
    } catch (error: unknown) {
      this.logger.warn(
        `TikTok sync failed: ${(error as Error).message}. Returning empty result.`,
      );
      return [];
    }
  }
}
