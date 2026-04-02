/**
 * migrate-instagram-cdn.ts
 *
 * Migrates all portfolio_items that still have Instagram/Facebook CDN URLs
 * (cdninstagram.com, scontent-*, fbcdn.net) to permanent Supabase Storage URLs.
 *
 * Usage:
 *   npx tsx scripts/migrate-instagram-cdn.ts
 *
 * Required env vars (loaded from .env in the same directory):
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY  (falls back to SUPABASE_KEY if not set)
 */

import { config } from 'dotenv';
import { resolve } from 'path';
import { createClient } from '@supabase/supabase-js';

// Load .env from project root (one level up from scripts/)
config({ path: resolve(__dirname, '../.env') });

// ─── Config ────────────────────────────────────────────────────────────────

const SUPABASE_URL = process.env.SUPABASE_URL ?? '';
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_KEY ?? '';

const STORAGE_BUCKET = 'product-images';
const STORAGE_PREFIX = 'instagram';

// Patterns that identify Instagram/Facebook CDN URLs
const CDN_PATTERNS = ['cdninstagram', 'scontent-', 'scontent.', 'fbcdn.net'];

// ─── Validation ─────────────────────────────────────────────────────────────

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error(
    '[ERROR] Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY / SUPABASE_KEY in .env',
  );
  process.exit(1);
}

if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.warn(
    '[WARN] SUPABASE_SERVICE_ROLE_KEY not found — falling back to SUPABASE_KEY.',
  );
  console.warn(
    '[WARN] Storage uploads may fail if RLS policies block the anon key.',
  );
}

// ─── Supabase client ────────────────────────────────────────────────────────

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// ─── Types ───────────────────────────────────────────────────────────────────

interface PortfolioItem {
  id: string;
  image_url: string;
  published: boolean;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function isCdnUrl(url: string): boolean {
  return CDN_PATTERNS.some((pattern) => url.includes(pattern));
}

/**
 * Downloads a CDN image and uploads it to Supabase Storage.
 * Returns the permanent public URL, or null on any failure.
 */
async function migrateImage(
  id: string,
  cdnUrl: string,
): Promise<{ newUrl: string } | { error: string }> {
  // Download
  let response: Response;
  try {
    response = await fetch(cdnUrl, {
      headers: {
        // Mimic a browser to reduce CDN 403s
        'User-Agent':
          'Mozilla/5.0 (compatible; MartaBot/1.0; +https://martasubliarte.com)',
      },
    });
  } catch (err) {
    return { error: `Network error: ${(err as Error).message}` };
  }

  if (!response.ok) {
    if (response.status === 410 || response.status === 403 || response.status === 404) {
      return { error: `URL expired or forbidden (HTTP ${response.status})` };
    }
    return { error: `HTTP ${response.status}` };
  }

  const contentType = response.headers.get('content-type') ?? 'image/jpeg';
  const ext = contentType.includes('png')
    ? 'png'
    : contentType.includes('webp')
      ? 'webp'
      : 'jpg';

  const storagePath = `${STORAGE_PREFIX}/${id}.${ext}`;

  let imageBuffer: Buffer;
  try {
    imageBuffer = Buffer.from(await response.arrayBuffer());
  } catch (err) {
    return { error: `Failed to read image body: ${(err as Error).message}` };
  }

  // Upload to Supabase Storage
  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, imageBuffer, {
      contentType,
      upsert: true, // Idempotent — safe for re-runs
    });

  if (uploadError) {
    return { error: `Storage upload failed: ${uploadError.message}` };
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);

  return { newUrl: publicUrl };
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log('=== Marta CDN Migration ===');
  console.log(`Bucket: ${STORAGE_BUCKET} / ${STORAGE_PREFIX}/`);
  console.log('');

  // Query all portfolio items with CDN URLs
  // We fetch all and filter in memory to avoid complex OR chains with LIKE
  const { data: allItems, error: fetchError } = await supabase
    .from('portfolio_items')
    .select('id, image_url, published')
    .order('created_at', { ascending: true });

  if (fetchError) {
    console.error('[ERROR] Failed to fetch portfolio_items:', fetchError.message);
    process.exit(1);
  }

  const items = (allItems ?? []) as PortfolioItem[];
  const cdnItems = items.filter((item) => isCdnUrl(item.image_url));

  console.log(`Total portfolio items:   ${items.length}`);
  console.log(`Items with CDN URLs:     ${cdnItems.length}`);

  if (cdnItems.length === 0) {
    console.log('\n[OK] No CDN URLs found. Nothing to migrate.');
    return;
  }

  console.log('');

  let migrated = 0;
  let failed = 0;
  let unpublished = 0;

  for (const item of cdnItems) {
    const result = await migrateImage(item.id, item.image_url);

    if ('error' in result) {
      const isExpired =
        result.error.includes('expired') ||
        result.error.includes('403') ||
        result.error.includes('410') ||
        result.error.includes('404');

      if (isExpired) {
        // Mark as unpublished so broken images never appear on the site
        if (item.published) {
          const { error: unpubError } = await supabase
            .from('portfolio_items')
            .update({ published: false })
            .eq('id', item.id);

          if (unpubError) {
            console.log(
              `[✗] ${item.id}: URL expired AND failed to unpublish — ${unpubError.message}`,
            );
            failed++;
          } else {
            console.log(`[~] ${item.id}: URL expired — marked as unpublished`);
            unpublished++;
          }
        } else {
          console.log(
            `[~] ${item.id}: URL expired — already unpublished, nothing to do`,
          );
          unpublished++;
        }
      } else {
        console.log(`[✗] ${item.id}: ${result.error}`);
        failed++;
      }
      continue;
    }

    // Update the DB record with the new permanent URL
    const { error: updateError } = await supabase
      .from('portfolio_items')
      .update({ image_url: result.newUrl, published: true })
      .eq('id', item.id);

    if (updateError) {
      console.log(
        `[✗] ${item.id}: DB update failed — ${updateError.message}`,
      );
      failed++;
      continue;
    }

    console.log(`[✓] ${item.id}: ${item.image_url} → ${result.newUrl}`);
    migrated++;
  }

  // ─── Summary ──────────────────────────────────────────────────────────────
  console.log('');
  console.log('=== Summary ===');
  console.log(`  Migrated    : ${migrated}`);
  console.log(`  Unpublished : ${unpublished} (expired CDN URLs — hidden from site)`);
  console.log(`  Failed      : ${failed}`);
  console.log(`  Total       : ${cdnItems.length}`);
  console.log('');

  if (failed > 0) {
    console.warn('[WARN] Some records failed to migrate. Check logs above.');
    process.exit(1);
  }

  if (migrated > 0 || unpublished > 0) {
    console.log('[OK] Migration complete.');
  }
}

main().catch((err: unknown) => {
  console.error('[FATAL]', (err as Error).message);
  process.exit(1);
});
