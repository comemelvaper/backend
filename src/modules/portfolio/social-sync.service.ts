import { Injectable, Logger, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
  media_type: 'photo' | 'video';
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
    /** More reliable thumbnail for video nodes */
    thumbnail_src?: string;
    edge_sidecar_to_children?: { edges: { node: { display_url: string } }[] };
    edge_media_to_caption: { edges: { node: { text: string } }[] };
  };
}

interface IgTimelineMedia {
  edges: IgEdge[];
  page_info: {
    has_next_page: boolean;
    end_cursor: string | null;
  };
  count: number;
}

interface IgProfileResponse {
  data?: {
    user?: {
      edge_owner_to_timeline_media?: IgTimelineMedia;
    };
  };
}


// ── Instagram feed API response shapes (paginated) ───────────────────────────

interface IgImageCandidate {
  url: string;
  width: number;
  height: number;
}

/**
 * Represents one item from /api/v1/feed/user/{userId}/
 *  - media_type: 1 = image, 2 = video, 8 = carousel/sidecar
 */
interface IgFeedItem {
  pk: string;
  code: string; // shortcode — stable identifier used as storage key
  media_type: 1 | 2 | 8;
  image_versions2?: { candidates: IgImageCandidate[] };
  /** Carousel children (media_type=8) */
  carousel_media?: Array<{ image_versions2?: { candidates: IgImageCandidate[] } }>;
  caption?: { text?: string };
}

interface IgFeedResponse {
  items: IgFeedItem[];
  more_available: boolean;
  next_max_id: string | null;
  status: string;
}

// ── TikTok — Apify clockworks/free-tiktok-scraper response shape ─────────────

/**
 * One item as returned by the Apify `clockworks/free-tiktok-scraper` actor.
 * Only the fields we actually consume are typed here.
 */
interface ApifyTikTokItem {
  id?: string;
  /** Caption / description text */
  text?: string;
  /** Cover image URLs (first is highest quality) */
  covers?: string[];
  /** Static cover URL (alternative field name used in some actor versions) */
  coverUrl?: string;
  /** Direct video URL */
  videoUrl?: string;
  /** Photo-carousel images */
  images?: Array<{ url?: string }>;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const STORAGE_BUCKET = 'product-images';
const STORAGE_PREFIX = 'portfolio';

const IG_USERNAME = 'martasubliarte';
const TT_USERNAME = 'martasubliarte';

// Instagram internal web API — works for public profiles without auth
const IG_PROFILE_URL = `https://www.instagram.com/api/v1/users/web_profile_info/?username=${IG_USERNAME}`;
/**
 * Paginated feed endpoint.
 * max_id is omitted on the first page; included (as next_max_id from prev response) on subsequent pages.
 */
const IG_FEED_URL = (userId: string, maxId?: string) =>
  `https://www.instagram.com/api/v1/feed/user/${userId}/?count=50${maxId ? `&max_id=${encodeURIComponent(maxId)}` : ''}`;
const IG_APP_ID = '936619743392459';
/** Max pages to fetch per sync run (safety cap — 12 items/page × 15 = 180 posts) */
const IG_MAX_PAGES = 15;

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

@Injectable()
export class SocialSyncService {
  private readonly logger = new Logger(SocialSyncService.name);
  private syncLock = false;

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly config: ConfigService,
  ) {}

  // ── Private helpers ───────────────────────────────────────────────────────

  /**
   * Downloads a CDN image and uploads it to Supabase Storage.
   *
   * The `stableKey` must be a deterministic, platform-unique identifier for
   * the post (e.g. the Instagram shortcode or TikTok video id).  Using a
   * stable key means the same post always maps to the same storage path,
   * so the `image_url` stored in the DB is idempotent across re-syncs and the
   * UNIQUE(image_url) constraint never fires on legitimate re-syncs.
   *
   * Falls back to the original CDN URL on error so the sync never drops items.
   */
  private async uploadImageToStorage(
    cdnUrl: string,
    source: 'instagram' | 'tiktok',
    stableKey: string,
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
      // Sanitize the stable key so it is safe as a filename
      const safeKey = stableKey.replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `${source}_${safeKey}.${ext}`;
      const storagePath = `${STORAGE_PREFIX}/${fileName}`;
      const imageBuffer = Buffer.from(await response.arrayBuffer());

      const client = this.supabaseService.getAdminClient();
      // upsert: true → if the file already exists from a previous sync, overwrite it.
      // This keeps the URL identical across re-syncs and avoids duplicate DB rows.
      const { error } = await client.storage
        .from(STORAGE_BUCKET)
        .upload(storagePath, imageBuffer, { contentType, upsert: true });

      if (error) {
        this.logger.warn(
          `Storage upload failed (${storagePath}): ${error.message} — using CDN fallback`,
        );
        return cdnUrl;
      }

      const {
        data: { publicUrl },
      } = client.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);

      this.logger.log(`Uploaded ${source}[${safeKey}] → ${publicUrl}`);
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

    // Build optional cookie header — improves rate-limit tolerance but is NOT required.
    const sessionId = this.config.get<string>('INSTAGRAM_SESSION_ID');
    const cookieHeader: Record<string, string> = sessionId
      ? { Cookie: `sessionid=${sessionId}; ds_user_id=0;` }
      : {};

    if (!sessionId) {
      this.logger.warn(
        'INSTAGRAM_SESSION_ID not set — proceeding without cookie auth (may hit rate limits on large accounts).',
      );
    }

    this.syncLock = true;
    this.logger.log(`Starting Instagram sync for @${IG_USERNAME}...`);

    try {
      // ── Step 1: Resolve the numeric user ID ────────────────────────────────
      const profileResp = await fetch(IG_PROFILE_URL, {
        headers: {
          'x-ig-app-id': IG_APP_ID,
          'User-Agent': BROWSER_UA,
          Accept: '*/*',
          'Accept-Language': 'es-ES,es;q=0.9',
          Referer: 'https://www.instagram.com/',
          Origin: 'https://www.instagram.com',
          'X-Requested-With': 'XMLHttpRequest',
          ...cookieHeader,
        },
      });

      if (!profileResp.ok) {
        if (profileResp.status === 429) {
          this.logger.warn(
            'Instagram returned 429 (rate limited). Set INSTAGRAM_SESSION_ID env var in Railway to reduce rate limiting. Retrying once in 3s...',
          );
          await new Promise((r) => setTimeout(r, 3000));

          const retryResp = await fetch(IG_PROFILE_URL, {
            headers: {
              'x-ig-app-id': IG_APP_ID,
              'User-Agent': BROWSER_UA,
              Accept: '*/*',
              'Accept-Language': 'es-ES,es;q=0.9',
              Referer: 'https://www.instagram.com/',
              Origin: 'https://www.instagram.com',
              'X-Requested-With': 'XMLHttpRequest',
              ...cookieHeader,
            },
          });

          if (!retryResp.ok) {
            this.logger.warn(
              `Instagram returned 429 (rate limited) again after retry — sync unavailable. Set INSTAGRAM_SESSION_ID env var in Railway to reduce rate limiting.`,
            );
            return {
              unavailable: true,
              code: 'INSTAGRAM_UNAVAILABLE',
              message: `Instagram no disponible temporalmente (HTTP 429 — rate limited). Configurá INSTAGRAM_SESSION_ID en Railway para reducir los rate limits. Las fotos del último sync se mantienen.`,
            };
          }

          // Retry succeeded — continue with the successful response
          const profileData = (await retryResp.json()) as IgProfileResponse;
          const userId = (
            profileData as unknown as {
              data?: { user?: { id?: string } };
            }
          ).data?.user?.id;

          if (!userId) {
            this.logger.warn('[Instagram Sync] Could not resolve user ID from profile API.');
            return {
              unavailable: true,
              code: 'INSTAGRAM_UNAVAILABLE',
              message: 'No se pudo obtener el ID de usuario de Instagram. Reintentá más tarde.',
            };
          }

          this.logger.log(`[Instagram Sync] Resolved user ID (after retry): ${userId}. Starting paginated fetch...`);

          return await this.fetchInstagramFeed(userId, cookieHeader);
        }

        this.logger.warn(
          `Instagram profile API returned HTTP ${profileResp.status} — sync unavailable`,
        );
        return {
          unavailable: true,
          code: 'INSTAGRAM_UNAVAILABLE',
          message: `Instagram no disponible temporalmente (HTTP ${profileResp.status}). Las fotos del último sync se mantienen.`,
        };
      }

      const profileData = (await profileResp.json()) as IgProfileResponse;
      const userId = (
        profileData as unknown as {
          data?: { user?: { id?: string } };
        }
      ).data?.user?.id;

      if (!userId) {
        this.logger.warn('[Instagram Sync] Could not resolve user ID from profile API.');
        return {
          unavailable: true,
          code: 'INSTAGRAM_UNAVAILABLE',
          message: 'No se pudo obtener el ID de usuario de Instagram. Reintentá más tarde.',
        };
      }

      this.logger.log(`[Instagram Sync] Resolved user ID: ${userId}. Starting paginated fetch...`);

      return await this.fetchInstagramFeed(userId, cookieHeader);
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

  /**
   * Paginates through the Instagram feed for a resolved userId and maps items to SyncedPost[].
   * Extracted so it can be reused by both the normal path and the 429-retry path.
   */
  private async fetchInstagramFeed(
    userId: string,
    cookieHeader: Record<string, string>,
  ): Promise<SyncedPost[]> {
    // ── Step 2: Paginate through ALL posts ───────────────────────────────────
    const allItems: IgFeedItem[] = [];
    let maxId: string | undefined;
    let page = 0;

    while (page < IG_MAX_PAGES) {
      const feedResp = await fetch(IG_FEED_URL(userId, maxId), {
        headers: {
          'x-ig-app-id': IG_APP_ID,
          'User-Agent': BROWSER_UA,
          Accept: '*/*',
          'Accept-Language': 'es-ES,es;q=0.9',
          Referer: 'https://www.instagram.com/',
          Origin: 'https://www.instagram.com',
          ...cookieHeader,
        },
      });

      if (!feedResp.ok) {
        this.logger.warn(
          `[Instagram Sync] Feed API returned HTTP ${feedResp.status} on page ${page + 1} — stopping pagination.`,
        );
        break;
      }

      const feedData = (await feedResp.json()) as IgFeedResponse;
      const items = feedData.items ?? [];
      allItems.push(...items);

      this.logger.log(
        `[Instagram Sync] Page ${page + 1}: ${items.length} items fetched (total so far: ${allItems.length}).`,
      );

      if (!feedData.more_available || !feedData.next_max_id) break;
      maxId = feedData.next_max_id;
      page++;

      // Polite 500ms delay between pages to avoid triggering rate limits
      await new Promise((r) => setTimeout(r, 500));
    }

    this.logger.log(`[Instagram Sync] ${allItems.length} total raw posts fetched across ${page + 1} page(s).`);

    // ── Step 3: Map feed items → SyncedPost (sequential to respect CDN) ─────
    const posts: SyncedPost[] = [];

    for (const item of allItems) {
      const caption = item.caption?.text ?? '';

      if (item.media_type === 2) {
        // Video — use the best available image candidate as thumbnail
        const cdnUrl = item.image_versions2?.candidates?.[0]?.url ?? '';
        if (!cdnUrl) continue;

        const imageUrl = await this.uploadImageToStorage(cdnUrl, 'instagram', item.code);
        posts.push({
          title: caption.slice(0, 80).trim() || 'Video de Instagram',
          description: caption.slice(0, 300),
          image_url: imageUrl,
          source: 'instagram',
          media_type: 'video',
        });
        continue;
      }

      if (item.media_type === 8) {
        // Carousel/sidecar — use first child image
        const firstChild = item.carousel_media?.[0];
        const cdnUrl =
          firstChild?.image_versions2?.candidates?.[0]?.url ??
          item.image_versions2?.candidates?.[0]?.url ??
          '';
        if (!cdnUrl) continue;

        const imageUrl = await this.uploadImageToStorage(cdnUrl, 'instagram', item.code);
        posts.push({
          title: caption.slice(0, 80).trim() || 'Post de Instagram',
          description: caption.slice(0, 300),
          image_url: imageUrl,
          source: 'instagram',
          media_type: 'photo',
        });
        continue;
      }

      // Image (media_type === 1)
      const cdnUrl = item.image_versions2?.candidates?.[0]?.url ?? '';
      if (!cdnUrl) continue;

      const imageUrl = await this.uploadImageToStorage(cdnUrl, 'instagram', item.code);
      posts.push({
        title: caption.slice(0, 80).trim() || 'Post de Instagram',
        description: caption.slice(0, 300),
        image_url: imageUrl,
        source: 'instagram',
        media_type: 'photo',
      });
    }

    this.logger.log(`[Instagram Sync] ${posts.length} posts ready to save.`);
    return posts;
  }

  /**
   * Fetches TikTok posts via the Apify `clockworks/free-tiktok-scraper` actor.
   *
   * The actor scrapes the profile server-side and returns structured JSON —
   * no cookie auth or HTML parsing required.  Each item exposes `id`, `text`,
   * `covers` (array of thumbnail URLs), and `videoUrl`.
   *
   * Required env var: APIFY_TOKEN
   */
  async syncTikTok(): Promise<SyncedPost[]> {
    const apifyToken = this.config.get<string>('APIFY_TOKEN');
    if (!apifyToken) {
      this.logger.warn(
        'APIFY_TOKEN env var not set — TikTok sync unavailable.',
      );
      return [];
    }

    this.logger.log(
      `Starting TikTok sync via Apify for @${TT_USERNAME}...`,
    );

    try {
      // ── Step 1: Start the Apify actor run ─────────────────────────────────
      const runResp = await fetch(
        `https://api.apify.com/v2/acts/clockworks~free-tiktok-scraper/runs?token=${apifyToken}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            profiles: [`https://www.tiktok.com/@${TT_USERNAME}`],
            resultsPerPage: 50,
            shouldDownloadVideos: false,
            shouldDownloadCovers: false,
          }),
        },
      );

      if (!runResp.ok) {
        this.logger.warn(
          `[TikTok Sync] Apify actor run failed — HTTP ${runResp.status}. Skipping.`,
        );
        return [];
      }

      const runData = (await runResp.json()) as {
        data?: { id?: string; defaultDatasetId?: string };
      };
      const runId = runData.data?.id;
      const datasetId = runData.data?.defaultDatasetId;

      if (!runId || !datasetId) {
        this.logger.warn('[TikTok Sync] Could not parse run ID from Apify response.');
        return [];
      }

      this.logger.log(`[TikTok Sync] Actor run started — runId: ${runId}, datasetId: ${datasetId}`);

      // ── Step 2: Poll until the run finishes (max 3 min) ───────────────────
      const maxWaitMs = 3 * 60 * 1000;
      const pollIntervalMs = 5_000;
      const deadline = Date.now() + maxWaitMs;
      let status = 'RUNNING';

      while (Date.now() < deadline && (status === 'RUNNING' || status === 'READY')) {
        await new Promise((r) => setTimeout(r, pollIntervalMs));

        const statusResp = await fetch(
          `https://api.apify.com/v2/actor-runs/${runId}?token=${apifyToken}`,
        );

        if (statusResp.ok) {
          const statusData = (await statusResp.json()) as {
            data?: { status?: string };
          };
          status = statusData.data?.status ?? status;
          this.logger.log(`[TikTok Sync] Run status: ${status}`);
        }
      }

      if (status !== 'SUCCEEDED') {
        this.logger.warn(
          `[TikTok Sync] Actor run did not succeed — final status: ${status}. Returning empty.`,
        );
        return [];
      }

      // ── Step 3: Fetch the structured dataset items ────────────────────────
      const dataResp = await fetch(
        `https://api.apify.com/v2/datasets/${datasetId}/items?token=${apifyToken}&format=json&clean=true`,
      );

      if (!dataResp.ok) {
        this.logger.warn(
          `[TikTok Sync] Dataset fetch failed — HTTP ${dataResp.status}.`,
        );
        return [];
      }

      const items = (await dataResp.json()) as ApifyTikTokItem[];

      this.logger.log(
        `[TikTok Sync] ${items.length} items received from Apify dataset.`,
      );

      // ── Step 4: Map Apify items → SyncedPost ──────────────────────────────
      const posts: SyncedPost[] = [];

      for (let index = 0; index < items.length; index++) {
        const item = items[index];
        const stableKey = item.id ?? `tt_${index}`;
        const caption = item.text ?? '';

        // Photo carousel: use first image URL
        if (item.images?.length) {
          const cdnUrl = item.images[0]?.url ?? '';
          if (!cdnUrl.startsWith('https://')) continue;

          const imageUrl = await this.uploadImageToStorage(cdnUrl, 'tiktok', stableKey);
          posts.push({
            title: caption.slice(0, 80).trim() || 'Foto en TikTok',
            description: caption.slice(0, 300),
            image_url: imageUrl,
            source: 'tiktok',
            media_type: 'photo',
          });
          continue;
        }

        // Video: use cover thumbnail (covers array, or coverUrl fallback)
        const coverUrl =
          item.covers?.[0] ??
          item.coverUrl ??
          '';

        if (!coverUrl.startsWith('https://')) continue;

        const imageUrl = await this.uploadImageToStorage(coverUrl, 'tiktok', stableKey);
        posts.push({
          title: caption.slice(0, 80).trim() || 'Video en TikTok',
          description: caption.slice(0, 300),
          image_url: imageUrl,
          source: 'tiktok',
          media_type: 'video',
        });
      }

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
