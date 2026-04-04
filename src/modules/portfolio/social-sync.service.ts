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

// ── Apify API response shapes ─────────────────────────────────────────────────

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

// ── Instagram — Apify actor item shape ───────────────────────────────────────

interface ApifyInstagramItem {
  id: string;
  shortCode: string;
  url: string;
  caption?: string;
  timestamp: string;
  displayUrl: string;
  type: string; // 'Image' | 'Video' | 'Sidecar'
}

// ── TikTok — Apify actor item shape ──────────────────────────────────────────

interface ApifyTikTokItem {
  id: string;
  text?: string;
  createTime: number;
  covers?: string[];
  coverUrl?: string;
  videoUrl?: string;
  webVideoUrl?: string;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const STORAGE_BUCKET = 'product-images';
const STORAGE_PREFIX = 'portfolio';

const IG_USERNAME = 'martasubliarte';
const TT_USERNAME = 'martasubliarte';

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const APIFY_BASE = 'https://api.apify.com/v2';
/** Poll interval in ms */
const APIFY_POLL_INTERVAL_MS = 5_000;
/** Max total wait for an Apify run: 3 minutes */
const APIFY_TIMEOUT_MS = 3 * 60 * 1_000;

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

  /**
   * Polls the Apify run until it reaches SUCCEEDED status, then returns the
   * `defaultDatasetId` so the caller can fetch items.
   *
   * Throws if the run FAILS, ABORTS, or TIMES_OUT, or if our polling deadline
   * is exceeded.
   */
  private async pollApifyRun(runId: string, token: string): Promise<string> {
    const deadline = Date.now() + APIFY_TIMEOUT_MS;

    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, APIFY_POLL_INTERVAL_MS));

      const resp = await fetch(
        `${APIFY_BASE}/actor-runs/${runId}?token=${token}`,
      );

      if (!resp.ok) {
        throw new Error(`Apify run status check failed: HTTP ${resp.status}`);
      }

      const body = (await resp.json()) as ApifyRunStatusResponse;
      const { status, defaultDatasetId } = body.data;

      this.logger.log(`[Apify] Run ${runId} status: ${status}`);

      if (status === 'SUCCEEDED') {
        return defaultDatasetId;
      }

      if (['FAILED', 'ABORTED', 'TIMED-OUT'].includes(status)) {
        throw new Error(`Apify run ${runId} ended with status: ${status}`);
      }

      // Still RUNNING or READY — keep polling
    }

    throw new Error(
      `Apify run ${runId} did not complete within ${APIFY_TIMEOUT_MS / 1000}s`,
    );
  }

  /**
   * Fetches all items from an Apify dataset.
   */
  private async fetchApifyDataset<T>(
    datasetId: string,
    token: string,
  ): Promise<T[]> {
    const resp = await fetch(
      `${APIFY_BASE}/datasets/${datasetId}/items?token=${token}`,
    );

    if (!resp.ok) {
      throw new Error(`Apify dataset fetch failed: HTTP ${resp.status}`);
    }

    return (await resp.json()) as T[];
  }

  // ── Public sync methods ───────────────────────────────────────────────────

  async syncInstagram(): Promise<SyncedPost[] | InstagramUnavailableResult> {
    if (this.syncLock) throw new ConflictException('Sync already in progress');

    const token = this.config.get<string>('APIFY_TOKEN');
    if (!token) {
      this.logger.warn('APIFY_TOKEN env var not set — Instagram sync skipped.');
      return {
        unavailable: true,
        code: 'INSTAGRAM_UNAVAILABLE',
        message:
          'APIFY_TOKEN no configurado. Configurá la variable en Railway para habilitar el sync.',
      };
    }

    this.syncLock = true;
    this.logger.log(
      `[Instagram Sync] Starting via Apify actor for @${IG_USERNAME}...`,
    );

    try {
      // ── Step 1: Trigger the Apify actor run ────────────────────────────────
      const startResp = await fetch(
        `${APIFY_BASE}/acts/apify~instagram-profile-scraper/runs?token=${token}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            usernames: [IG_USERNAME],
            resultsLimit: 50,
          }),
        },
      );

      if (!startResp.ok) {
        const text = await startResp.text();
        this.logger.warn(
          `[Instagram Sync] Failed to start Apify run: HTTP ${startResp.status} — ${text}`,
        );
        return {
          unavailable: true,
          code: 'INSTAGRAM_UNAVAILABLE',
          message: `No se pudo iniciar el actor de Apify (HTTP ${startResp.status}). Las fotos del último sync se mantienen.`,
        };
      }

      const startBody = (await startResp.json()) as ApifyRunResponse;
      const runId = startBody.data.id;
      this.logger.log(
        `[Instagram Sync] Apify run started: ${runId}. Polling...`,
      );

      // ── Step 2: Poll until finished ────────────────────────────────────────
      const datasetId = await this.pollApifyRun(runId, token);
      this.logger.log(`[Instagram Sync] Run succeeded. Dataset: ${datasetId}`);

      // ── Step 3: Fetch results ──────────────────────────────────────────────
      const items = await this.fetchApifyDataset<ApifyInstagramItem>(
        datasetId,
        token,
      );
      this.logger.log(
        `[Instagram Sync] ${items.length} raw items fetched from dataset.`,
      );

      // ── Step 4: Map to SyncedPost ──────────────────────────────────────────
      const posts: SyncedPost[] = [];

      for (const item of items) {
        if (!item.displayUrl || !item.shortCode) continue;

        const imageUrl = await this.uploadImageToStorage(
          item.displayUrl,
          'instagram',
          item.shortCode,
        );

        const caption = item.caption ?? '';
        const isVideo = item.type === 'Video';

        posts.push({
          title:
            caption.slice(0, 80).trim() ||
            (isVideo ? 'Video de Instagram' : 'Post de Instagram'),
          description: caption.slice(0, 300),
          image_url: imageUrl,
          source: 'instagram',
          media_type: isVideo ? 'video' : 'photo',
        });
      }

      this.logger.log(`[Instagram Sync] ${posts.length} posts ready to save.`);
      return posts;
    } catch (error: unknown) {
      this.logger.warn(`[Instagram Sync] Failed: ${(error as Error).message}`);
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
      'Instagram token refresh is no longer applicable. Sync now uses Apify.',
    );
  }

  /**
   * Fetches TikTok posts via the Apify `clockworks/free-tiktok-scraper` actor.
   *
   * Required env var: APIFY_TOKEN
   */
  async syncTikTok(): Promise<SyncedPost[]> {
    const token = this.config.get<string>('APIFY_TOKEN');
    if (!token) {
      this.logger.warn('APIFY_TOKEN env var not set — TikTok sync skipped.');
      return [];
    }

    this.logger.log(
      `[TikTok Sync] Starting via Apify actor for @${TT_USERNAME}...`,
    );

    try {
      // ── Step 1: Trigger the Apify actor run ────────────────────────────────
      const startResp = await fetch(
        `${APIFY_BASE}/acts/clockworks~free-tiktok-scraper/runs?token=${token}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            profiles: [`https://www.tiktok.com/@${TT_USERNAME}`],
            resultsPerPage: 50,
          }),
        },
      );

      if (!startResp.ok) {
        const text = await startResp.text();
        this.logger.warn(
          `[TikTok Sync] Failed to start Apify run: HTTP ${startResp.status} — ${text}`,
        );
        return [];
      }

      const startBody = (await startResp.json()) as ApifyRunResponse;
      const runId = startBody.data.id;
      this.logger.log(`[TikTok Sync] Apify run started: ${runId}. Polling...`);

      // ── Step 2: Poll until finished ────────────────────────────────────────
      const datasetId = await this.pollApifyRun(runId, token);
      this.logger.log(`[TikTok Sync] Run succeeded. Dataset: ${datasetId}`);

      // ── Step 3: Fetch results ──────────────────────────────────────────────
      const items = await this.fetchApifyDataset<ApifyTikTokItem>(
        datasetId,
        token,
      );
      this.logger.log(
        `[TikTok Sync] ${items.length} raw items fetched from dataset.`,
      );

      // ── Step 4: Map to SyncedPost ──────────────────────────────────────────
      const posts: SyncedPost[] = [];

      for (const item of items) {
        const stableKey = item.id;
        if (!stableKey) continue;

        const coverCdnUrl = item.covers?.[0] ?? item.coverUrl ?? '';
        if (!coverCdnUrl) continue;

        const imageUrl = await this.uploadImageToStorage(
          coverCdnUrl,
          'tiktok',
          stableKey,
        );

        const caption = item.text ?? '';
        const permalink =
          item.webVideoUrl ??
          `https://www.tiktok.com/@${TT_USERNAME}/video/${item.id}`;

        // createTime is a unix timestamp in seconds
        const postedAt = item.createTime
          ? new Date(item.createTime * 1000).toISOString()
          : new Date().toISOString();

        void permalink; // stored for potential future use
        void postedAt; // stored for potential future use

        posts.push({
          title: caption.slice(0, 80).trim() || 'Video en TikTok',
          description: caption.slice(0, 300),
          image_url: imageUrl,
          source: 'tiktok',
          media_type: 'video',
        });
      }

      this.logger.log(`[TikTok Sync] ${posts.length} posts ready to save.`);
      return posts;
    } catch (error: unknown) {
      this.logger.warn(
        `[TikTok Sync] Failed: ${(error as Error).message}. Returning empty result.`,
      );
      return [];
    }
  }
}
