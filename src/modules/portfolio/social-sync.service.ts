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
}

export interface InstagramTokenRefreshResult {
  access_token: string;
  token_type: string;
  expires_in: number;
}

// ── Apify response shapes ─────────────────────────────────────────────────────

interface ApifyRunResponse {
  data: {
    id: string;
    status: string;
    defaultDatasetId: string;
  };
}

interface ApifyRunStatusResponse {
  data: {
    id: string;
    status: string;
    defaultDatasetId: string;
  };
}

interface ApifyInstagramItem {
  shortCode?: string;
  displayUrl?: string;
  imageUrl?: string;
  caption?: string;
  type?: string; // 'Image' | 'Video' | 'Sidecar'
  timestamp?: string;
}

interface ApifyTikTokItem {
  id?: string;
  text?: string;
  videoMeta?: {
    coverUrl?: string;
  };
  covers?: string[];
  imageUrls?: string[];
}

// ── Constants ─────────────────────────────────────────────────────────────────

const STORAGE_BUCKET = 'product-images';
const STORAGE_PREFIX = 'portfolio';
const APIFY_BASE = 'https://api.apify.com/v2';
const POLL_INTERVAL_MS = 3_000;
const RUN_TIMEOUT_MS = 120_000;

@Injectable()
export class SocialSyncService {
  private readonly logger = new Logger(SocialSyncService.name);
  private syncLock = false;

  constructor(
    private readonly config: ConfigService,
    private readonly supabaseService: SupabaseService,
  ) {}

  // ── Private helpers ───────────────────────────────────────────────────────

  /**
   * Downloads a CDN image and uploads it to Supabase Storage.
   * Returns the permanent public URL on success.
   * On failure, returns the original CDN URL as fallback (with a warning) so
   * the item is NOT dropped — CDN URLs may expire but at least the sync works now.
   */
  private async uploadImageToStorage(
    cdnUrl: string,
    source: 'instagram' | 'tiktok',
    index: number,
  ): Promise<string> {
    try {
      const response = await fetch(cdnUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          'Accept-Language': 'es-ES,es;q=0.9',
          Referer: 'https://www.instagram.com/',
          'sec-fetch-dest': 'image',
          'sec-fetch-mode': 'no-cors',
          'sec-fetch-site': 'cross-site',
        },
      });
      if (!response.ok) {
        this.logger.warn(
          `Could not download image from ${cdnUrl}: HTTP ${response.status} — falling back to CDN URL`,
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
        .upload(storagePath, imageBuffer, {
          contentType,
          upsert: false,
        });

      if (error) {
        this.logger.warn(
          `Failed to upload image to storage (${storagePath}): ${error.message} — falling back to CDN URL`,
        );
        return cdnUrl;
      }

      const {
        data: { publicUrl },
      } = client.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);

      this.logger.log(`Uploaded ${cdnUrl} → ${publicUrl}`);
      return publicUrl;
    } catch (err: unknown) {
      this.logger.warn(
        `Image upload error for ${cdnUrl}: ${(err as Error).message} — falling back to CDN URL`,
      );
      return cdnUrl;
    }
  }

  /**
   * Starts an Apify actor run and returns the run ID.
   */
  private async startApifyRun(
    actorId: string,
    input: Record<string, unknown>,
    token: string,
  ): Promise<string> {
    const url = `${APIFY_BASE}/acts/${actorId}/runs`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Apify run start failed (${response.status}): ${text}`);
    }

    const data = (await response.json()) as ApifyRunResponse;
    return data.data.id;
  }

  /**
   * Polls an Apify run every POLL_INTERVAL_MS until it reaches a terminal status
   * or RUN_TIMEOUT_MS is exceeded. Returns the defaultDatasetId on success.
   */
  private async waitForApifyRun(
    runId: string,
    token: string,
  ): Promise<string> {
    const deadline = Date.now() + RUN_TIMEOUT_MS;

    while (Date.now() < deadline) {
      await new Promise<void>((res) => setTimeout(res, POLL_INTERVAL_MS));

      const response = await fetch(`${APIFY_BASE}/actor-runs/${runId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        throw new Error(`Apify run status check failed (${response.status})`);
      }

      const data = (await response.json()) as ApifyRunStatusResponse;
      const { status, defaultDatasetId } = data.data;

      this.logger.log(`Apify run ${runId} — status: ${status}`);

      if (status === 'SUCCEEDED') return defaultDatasetId;

      if (['FAILED', 'ABORTED', 'TIMED-OUT'].includes(status)) {
        throw new Error(`Apify run ${runId} ended with status: ${status}`);
      }
    }

    throw new Error(
      `Apify run ${runId} timed out after ${RUN_TIMEOUT_MS / 1000}s`,
    );
  }

  /**
   * Fetches up to `limit` items from an Apify dataset.
   * The dataset endpoint returns a bare JSON array.
   */
  private async fetchApifyDataset<T>(
    datasetId: string,
    token: string,
    limit = 200,
  ): Promise<T[]> {
    const url = `${APIFY_BASE}/datasets/${datasetId}/items?limit=${limit}`;
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      throw new Error(
        `Apify dataset fetch failed (${response.status}): ${await response.text()}`,
      );
    }

    const raw = await response.json();
    return (Array.isArray(raw) ? raw : (raw as { items?: T[] }).items ?? []) as T[];
  }

  // ── Public sync methods ───────────────────────────────────────────────────

  async syncInstagram(): Promise<SyncedPost[] | InstagramUnavailableResult> {
    if (this.syncLock) throw new ConflictException('Sync already in progress');

    const token = this.config.get<string>('APIFY_API_TOKEN');

    if (!token) {
      this.logger.warn('Instagram sync skipped: APIFY_API_TOKEN not configured.');
      return {
        unavailable: true,
        code: 'INSTAGRAM_UNAVAILABLE',
        message:
          'Apify no configurado. Configurá APIFY_API_TOKEN en las variables de entorno.',
      };
    }

    this.syncLock = true;
    this.logger.log('Starting Instagram sync via Apify (apify/instagram-scraper)...');

    try {
      const runId = await this.startApifyRun(
        'apify~instagram-scraper',
        {
          directUrls: ['https://www.instagram.com/martasubliarte/'],
          resultsType: 'posts',
          resultsLimit: 200,
          addParentData: false,
          // Ask Apify to host images on its own CDN — those URLs don't expire
          // unlike raw Instagram CDN URLs (scontent-*.cdninstagram.com)
          downloadPhotos: true,
          // Only fetch posts from 2020 onwards to avoid very old content
          onlyPostsNewerThan: '2020-01-01',
        },
        token,
      );

      this.logger.log(`Apify Instagram run started: ${runId}`);

      const datasetId = await this.waitForApifyRun(runId, token);

      const rawItems = await this.fetchApifyDataset<ApifyInstagramItem>(
        datasetId,
        token,
        200,
      );

      this.logger.log(
        `[Instagram Sync] Apify returned ${rawItems.length} raw items.`,
      );

      // Keep only image posts (Image / Sidecar) with a valid HTTPS displayUrl
      const filtered = rawItems.filter((item) => {
        const url = item.displayUrl ?? item.imageUrl ?? '';
        const type = (item.type ?? 'Image').toLowerCase();
        return (
          (type === 'image' || type === 'sidecar') &&
          url.startsWith('https://')
        );
      });

      this.logger.log(
        `[Instagram Sync] After type filter (image/sidecar): ${filtered.length}/${rawItems.length} items passed.`,
      );

      const posts = await Promise.all(
        filtered.map(async (item, index) => {
          const cdnUrl = (item.displayUrl ?? item.imageUrl)!;
          const imageUrl = await this.uploadImageToStorage(
            cdnUrl,
            'instagram',
            index,
          );

          const caption = item.caption ?? '';
          return {
            title: caption.slice(0, 80).trim() || 'Post de Instagram',
            description: caption.slice(0, 300),
            image_url: imageUrl,
            source: 'instagram' as const,
          } satisfies SyncedPost;
        }),
      );

      this.logger.log(
        `[Instagram Sync] ${posts.length} posts ready to save (uploaded to Supabase Storage or CDN fallback). category=instagram`,
      );

      return posts;
    } catch (error: unknown) {
      this.logger.warn(
        `Instagram Apify sync failed: ${(error as Error).message}`,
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
   * No longer applicable — Instagram now syncs via Apify, not the Graph API.
   * Kept for backward-compatibility with the controller import.
   */
  async refreshInstagramToken(): Promise<InstagramTokenRefreshResult> {
    throw new Error(
      'Instagram token refresh is no longer applicable. ' +
        'Sync now uses Apify — configure APIFY_API_TOKEN in environment variables.',
    );
  }

  async syncTikTok(): Promise<SyncedPost[]> {
    const token = this.config.get<string>('APIFY_API_TOKEN');

    if (!token) {
      this.logger.warn('TikTok sync skipped: APIFY_API_TOKEN not configured.');
      return [];
    }

    this.logger.log('Starting TikTok sync via Apify (clockworks/tiktok-scraper)...');

    try {
      const runId = await this.startApifyRun(
        'clockworks~tiktok-scraper',
        {
          profiles: ['martasubliarte'],
          resultsPerPage: 100,
          // Only fetch posts published from 2020 onwards
          publishedAfter: '2020-01-01',
        },
        token,
      );

      this.logger.log(`Apify TikTok run started: ${runId}`);

      const datasetId = await this.waitForApifyRun(runId, token);

      const rawItems = await this.fetchApifyDataset<ApifyTikTokItem>(
        datasetId,
        token,
        100,
      );

      this.logger.log(
        `[TikTok Sync] Apify returned ${rawItems.length} raw items.`,
      );

      const filtered = rawItems.filter((item) => {
        const url =
          item.videoMeta?.coverUrl ??
          item.covers?.[0] ??
          item.imageUrls?.[0] ??
          '';
        return url.startsWith('https://');
      });

      this.logger.log(
        `[TikTok Sync] After cover URL filter: ${filtered.length}/${rawItems.length} items passed.`,
      );

      const posts = await Promise.all(
        filtered.map(async (item, index) => {
          const cdnUrl = (item.videoMeta?.coverUrl ??
            item.covers?.[0] ??
            item.imageUrls?.[0])!;

          const imageUrl = await this.uploadImageToStorage(
            cdnUrl,
            'tiktok',
            index,
          );

          const caption = item.text ?? '';
          return {
            title: caption.slice(0, 80).trim() || 'Video en TikTok',
            description: caption.slice(0, 300),
            image_url: imageUrl,
            source: 'tiktok' as const,
          } satisfies SyncedPost;
        }),
      );

      this.logger.log(
        `[TikTok Sync] ${posts.length} posts ready to save (uploaded to Supabase Storage or CDN fallback). category=tiktok`,
      );

      return posts;
    } catch (error: unknown) {
      this.logger.warn(
        `TikTok Apify sync failed: ${(error as Error).message}. Returning empty result.`,
      );
      return [];
    }
  }
}
