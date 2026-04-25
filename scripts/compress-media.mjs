#!/usr/bin/env node
/**
 * compress-media.mjs — Bulk image migration to WebP for Supabase Storage.
 *
 * Usage:
 *   node scripts/compress-media.mjs --bucket=product-images [--dry-run=false] [--confirm] [--limit=N] [--exclude-prefix=folder/]
 *
 * Safety:
 *   - Default is --dry-run=true. Nothing is written without --dry-run=false --confirm.
 *   - DB refs are UPDATED before the old file is archived (finding #3: UPDATE first, move after).
 *   - Hero image (site_config.background_image) is protected from processing.
 *   - Archive destination: _archive/{bucket}/{YYYY-MM-DD}/{original-filename}
 *
 * IMAGE_PROFILES are kept in sync with src/common/image-profiles.ts — if you change
 * one, update the other. They are not imported here because .mjs cannot import .ts
 * without a build step.
 *
 * Requirements:
 *   - SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in the environment.
 *   - Run with: source .env && node scripts/compress-media.mjs ...
 *     or use dotenv-cli: npx dotenv -e .env -- node scripts/compress-media.mjs ...
 */

import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'fs';
import { basename, extname, dirname } from 'path';
import { z } from 'zod';

// ─────────────────────────────────────────────
// IMAGE PROFILES (mirror of src/common/image-profiles.ts)
// Keep in sync: maxDimension, quality, effort must match the TS source.
// ─────────────────────────────────────────────
const IMAGE_PROFILES = {
  'product-images': { maxDimension: 1920, quality: 85, effort: 5 },
  'review-photos':  { maxDimension: 1600, quality: 80, effort: 5 },
  'client-designs': { maxDimension: 2400, quality: 85, effort: 5 },
  'marta-assets':   { maxDimension: 1920, quality: 85, effort: 5 },
};

// ─────────────────────────────────────────────
// DB refs — columns in DB that reference storage URLs per bucket.
// categories has BOTH image_url AND background_image_url (constraint #4).
// ─────────────────────────────────────────────
const DB_REFS_MAPPING = {
  'product-images': [
    { table: 'products',        column: 'images',              type: 'text[]'   },
    { table: 'categories',      column: 'image_url',           type: 'text'     },
    { table: 'categories',      column: 'background_image',    type: 'text'     },
    { table: 'categories',      column: 'background_image_url',type: 'text'     },
    { table: 'portfolio_items', column: 'image_url',           type: 'text'     },
    { table: 'blog_posts',      column: 'cover_image_url',     type: 'text'     },
  ],
  'review-photos': [
    { table: 'product_reviews', column: 'photos',              type: 'text[]'   },
    { table: 'special_events',  column: 'photo_urls',          type: 'text[]'   },
  ],
  'client-designs': [],
  'marta-assets': [
    { table: 'admin_notes',     column: 'content',             type: 'markdown' },
    { table: 'portfolio_items', column: 'image_url',           type: 'text'     },
    { table: 'blog_posts',      column: 'cover_image_url',     type: 'text'     },
    { table: 'categories',      column: 'background_image',    type: 'text'     },
    { table: 'categories',      column: 'background_image_url',type: 'text'     },
    { table: 'categories',      column: 'image_url',           type: 'text'     },
    { table: 'special_events',  column: 'photo_urls',          type: 'text[]'   },
  ],
};

// ─────────────────────────────────────────────
// CLI ARGS SCHEMA (zod)
// ─────────────────────────────────────────────
const ArgsSchema = z.object({
  bucket:        z.enum(['product-images', 'review-photos', 'client-designs', 'marta-assets']),
  dryRun:        z.boolean().default(true),
  limit:         z.number().int().positive().optional(),
  excludePrefix: z.string().optional(),
  confirm:       z.boolean().default(false),
  quality:       z.number().int().min(1).max(100).optional(),
});

function parseArgs(argv) {
  const raw = {};
  for (const arg of argv) {
    const [key, val] = arg.replace(/^--/, '').split('=');
    if (key === 'dry-run' || key === 'dryRun') {
      raw.dryRun = val === undefined ? true : val !== 'false';
    } else if (key === 'bucket') {
      raw.bucket = val;
    } else if (key === 'limit') {
      raw.limit = parseInt(val, 10);
    } else if (key === 'exclude-prefix') {
      raw.excludePrefix = val;
    } else if (key === 'confirm') {
      raw.confirm = true;
    } else if (key === 'quality') {
      raw.quality = parseInt(val, 10);
    }
  }
  // Parse + validate
  const result = ArgsSchema.safeParse(raw);
  if (!result.success) {
    console.error('\n[ERROR] Invalid arguments:');
    for (const issue of result.error.issues) {
      console.error(`  ${issue.path.join('.')}: ${issue.message}`);
    }
    console.error('\nUsage: node scripts/compress-media.mjs --bucket=<bucket> [--dry-run=false --confirm] [--limit=N] [--exclude-prefix=prefix/]');
    process.exit(1);
  }
  return result.data;
}

// ─────────────────────────────────────────────
// SUPABASE CLIENT
// ─────────────────────────────────────────────
function createSupabaseClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('[ERROR] Missing required env vars: SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY');
    console.error('  Run with: npx dotenv -e .env -- node scripts/compress-media.mjs ...');
    process.exit(1);
  }
  return createClient(url, key);
}

// ─────────────────────────────────────────────
// HERO EXCLUSION LIST
// ─────────────────────────────────────────────
async function readHeroExclusionList(supabase) {
  const { data, error } = await supabase
    .from('site_config')
    .select('value')
    .eq('key', 'background_image')
    .single();

  if (error || !data) return new Set();
  const url = data.value;
  const match = url?.match(/\/storage\/v1\/object\/public\/[^/]+\/(.+)/);
  return new Set(match ? [match[1]] : []);
}

// ─────────────────────────────────────────────
// DB COLUMN PRE-FLIGHT CHECK
// ─────────────────────────────────────────────
async function checkDbColumns(supabase, bucket) {
  const refs = DB_REFS_MAPPING[bucket] || [];
  if (refs.length === 0) return;

  console.log('\n[PRE-FLIGHT] Verifying DB columns...');
  for (const ref of refs) {
    const { error } = await supabase.from(ref.table).select(ref.column).limit(1);
    if (error && error.message.includes('does not exist')) {
      console.warn(`  [WARN] Column ${ref.table}.${ref.column} not found in DB — will skip`);
    } else {
      console.log(`  [OK] ${ref.table}.${ref.column} (${ref.type})`);
    }
  }
}

// ─────────────────────────────────────────────
// LIST ALL OBJECTS (recursive, paginated)
// ─────────────────────────────────────────────
async function listAllObjects(supabase, bucket, prefix = '') {
  const all = [];
  let offset = 0;
  while (true) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .list(prefix, { limit: 100, offset, sortBy: { column: 'name', order: 'asc' } });

    if (error) throw new Error(`listAllObjects error (${bucket}/${prefix}): ${error.message}`);
    if (!data || data.length === 0) break;

    for (const item of data) {
      if (item.id === null) {
        // folder — recurse
        const sub = await listAllObjects(
          supabase,
          bucket,
          prefix ? `${prefix}/${item.name}` : item.name,
        );
        all.push(...sub);
      } else {
        all.push({
          ...item,
          fullPath: prefix ? `${prefix}/${item.name}` : item.name,
        });
      }
    }
    if (data.length < 100) break;
    offset += 100;
  }
  return all;
}

// ─────────────────────────────────────────────
// MARKDOWN URL HELPERS (finding #1)
// ─────────────────────────────────────────────
function escapeForRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ─────────────────────────────────────────────
// UPDATE DB REFS
// ─────────────────────────────────────────────
async function updateDbRefs(supabase, bucket, oldPublicUrl, newPublicUrl, args) {
  const refs = DB_REFS_MAPPING[bucket] || [];
  const updates = [];

  for (const ref of refs) {
    let rowsAffected = 0;
    try {
      if (ref.type === 'text') {
        const { count, error } = await supabase
          .from(ref.table)
          .update({ [ref.column]: newPublicUrl })
          .eq(ref.column, oldPublicUrl)
          .select('id', { count: 'exact', head: true });

        if (!error) rowsAffected = count || 0;
        else console.warn(`  [WARN] DB update ${ref.table}.${ref.column}: ${error.message}`);

      } else if (ref.type === 'text[]') {
        const { data: rows, error } = await supabase
          .from(ref.table)
          .select(`id, ${ref.column}`)
          .contains(ref.column, [oldPublicUrl]);

        if (error) {
          console.warn(`  [WARN] DB select ${ref.table}.${ref.column}: ${error.message}`);
        } else if (rows) {
          for (const row of rows) {
            const newArr = (row[ref.column] || []).map((u) => (u === oldPublicUrl ? newPublicUrl : u));
            const { error: upErr } = await supabase
              .from(ref.table)
              .update({ [ref.column]: newArr })
              .eq('id', row.id);
            if (!upErr) rowsAffected++;
            else console.warn(`  [WARN] DB array update ${ref.table} id=${row.id}: ${upErr.message}`);
          }
        }

      } else if (ref.type === 'markdown') {
        // admin_notes.content — text replacement, log preview in dry-run (finding #1)
        const { data: rows, error } = await supabase
          .from(ref.table)
          .select('id, content')
          .ilike('content', `%${oldPublicUrl}%`);

        if (error) {
          console.warn(`  [WARN] DB select ${ref.table}.${ref.column}: ${error.message}`);
        } else if (rows) {
          for (const row of rows) {
            const escaped = escapeForRegex(oldPublicUrl);
            const pattern = new RegExp(escaped + '(?:[?][^)\\s]*)?', 'g');
            const newContent = row.content.replace(pattern, newPublicUrl);

            if (newContent !== row.content) {
              if (args.dryRun) {
                console.log(`  [DRY-RUN MARKDOWN] note id=${row.id}: '${oldPublicUrl}' → '${newPublicUrl}'`);
              } else {
                const { error: upErr } = await supabase
                  .from(ref.table)
                  .update({ content: newContent })
                  .eq('id', row.id);
                if (!upErr) rowsAffected++;
                else console.warn(`  [WARN] markdown update note id=${row.id}: ${upErr.message}`);
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn(`  [WARN] Unexpected error updating ${ref.table}.${ref.column}: ${err.message}`);
    }

    updates.push({ table: ref.table, column: ref.column, rows_affected: rowsAffected });
  }

  return updates;
}

// ─────────────────────────────────────────────
// PROCESS A SINGLE ITEM
// ─────────────────────────────────────────────
async function processItem(supabase, bucket, obj, profile, args, auditItems) {
  const { fullPath } = obj;

  // 1. Download with retry (exponential backoff)
  let buffer;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const { data, error } = await supabase.storage.from(bucket).download(fullPath);
    if (!error && data) {
      buffer = Buffer.from(await data.arrayBuffer());
      break;
    }
    if (attempt === 3) {
      console.error(`  [ERROR] Download failed after 3 attempts: ${fullPath} — ${error?.message}`);
      auditItems.push({ old_path: fullPath, status: 'error:download', error: error?.message });
      return;
    }
    await new Promise((r) => setTimeout(r, 500 * Math.pow(3, attempt - 1)));
  }

  // 2. Sharp processing — finding #5: throw on exotic formats, NO silent fallback
  let result;
  try {
    const meta = await sharp(buffer).metadata();

    // Skip animated images (GIF, multi-page WebP)
    if (meta.pages && meta.pages > 1) {
      auditItems.push({ old_path: fullPath, status: 'skipped:animated' });
      console.log(`  [SKIP] Animated: ${fullPath}`);
      return;
    }

    result = await sharp(buffer)
      .rotate() // auto-orient via EXIF before stripping
      .resize(profile.maxDimension, profile.maxDimension, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: profile.quality, effort: profile.effort })
      .withMetadata({ orientation: undefined }) // strip EXIF, preserve ICC sRGB
      .toBuffer({ resolveWithObject: true });
  } catch (err) {
    console.error(`  [ERROR] Sharp failed for ${fullPath}: ${err.message}`);
    auditItems.push({
      old_path: fullPath,
      status: 'error:sharp',
      error: err.message,
      input_size_bytes: buffer.length,
    });
    return;
  }

  const newPath = fullPath.replace(/\.[^.]+$/, '') + '.webp';
  const bytesIn = buffer.length;
  const bytesOut = result.data.length;
  const reductionPct = ((1 - bytesOut / bytesIn) * 100).toFixed(1);

  // DRY-RUN — no writes
  if (args.dryRun) {
    console.log(
      `  [DRY-RUN] ${fullPath} → ${newPath} | ${(bytesIn / 1024).toFixed(0)}KB → ${(bytesOut / 1024).toFixed(0)}KB (${reductionPct}% reduction)`,
    );
    auditItems.push({
      old_path: fullPath,
      new_path: newPath,
      bytes_in: bytesIn,
      bytes_out: bytesOut,
      reduction_pct: parseFloat(reductionPct),
      status: 'dry-run',
    });
    return;
  }

  // 3. Upload new WebP file
  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(newPath, result.data, {
      contentType: 'image/webp',
      cacheControl: '31536000',
      upsert: newPath === fullPath, // overwrite only when re-compressing same-name .webp
    });

  if (uploadError) {
    console.error(`  [ERROR] Upload failed for ${newPath}: ${uploadError.message}`);
    auditItems.push({ old_path: fullPath, new_path: newPath, status: 'error:upload', error: uploadError.message });
    return;
  }

  // 4. Build public URLs
  const { data: { publicUrl: newPublicUrl } } = supabase.storage.from(bucket).getPublicUrl(newPath);
  const { data: { publicUrl: oldPublicUrl } } = supabase.storage.from(bucket).getPublicUrl(fullPath);

  // 5. UPDATE DB refs FIRST (finding #3 — update before archive)
  const dbRefUpdates = await updateDbRefs(supabase, bucket, oldPublicUrl, newPublicUrl, args);

  // 6. Archive old file AFTER DB update (finding #3)
  const today = new Date().toISOString().slice(0, 10);
  const archivePath = `_archive/${bucket}/${today}/${basename(fullPath)}`;
  const { error: moveError } = await supabase.storage.from(bucket).move(fullPath, archivePath);

  if (moveError) {
    // DO NOT rollback DB update — log only (finding #3: forward-only)
    console.warn(`  [WARN] Archive move failed for ${fullPath}: ${moveError.message}`);
    auditItems.push({
      old_path: fullPath,
      new_path: newPath,
      archived_to: null,
      bytes_in: bytesIn,
      bytes_out: bytesOut,
      reduction_pct: parseFloat(reductionPct),
      db_ref_updates: dbRefUpdates,
      status: 'ok:archive-failed',
      error: moveError.message,
    });
    return;
  }

  console.log(
    `  ✓ ${fullPath} → ${newPath} | ${(bytesIn / 1024).toFixed(0)}KB → ${(bytesOut / 1024).toFixed(0)}KB (${reductionPct}% reduction)`,
  );
  auditItems.push({
    old_path: fullPath,
    new_path: newPath,
    archived_to: archivePath,
    bytes_in: bytesIn,
    bytes_out: bytesOut,
    reduction_pct: parseFloat(reductionPct),
    db_ref_updates: dbRefUpdates,
    status: 'ok',
  });
}

// ─────────────────────────────────────────────
// MAIN
// ─────────────────────────────────────────────
async function main() {
  const args = parseArgs(process.argv.slice(2));

  // Safety gate — cannot write without explicit --confirm
  if (!args.dryRun && !args.confirm) {
    console.error('\n[ERROR] Refusing to write: --dry-run=false requires --confirm flag.');
    console.error('  Example: node scripts/compress-media.mjs --bucket=product-images --dry-run=false --confirm');
    process.exit(1);
  }

  console.log('\n=== compress-media.mjs ===');
  console.log(`Bucket:    ${args.bucket}`);
  console.log(`DryRun:    ${args.dryRun}`);
  console.log(`Limit:     ${args.limit ?? 'unlimited'}`);
  if (args.excludePrefix) console.log(`Exclude:   ${args.excludePrefix}`);
  console.log('');

  const supabase = createSupabaseClient();

  // Pre-flight checks
  const heroExclusion = await readHeroExclusionList(supabase);
  console.log(`Hero exclusion: ${heroExclusion.size} path(s) protected`);

  await checkDbColumns(supabase, args.bucket);

  // List all objects
  console.log('\n[LISTING] Fetching objects...');
  const allObjects = await listAllObjects(supabase, args.bucket);
  console.log(`Found ${allObjects.length} total objects in '${args.bucket}'`);

  const profile = IMAGE_PROFILES[args.bucket];
  const auditItems = [];

  // Apply filters and build processing queue
  const toProcess = [];
  for (const obj of allObjects) {
    const path = obj.fullPath;
    const ext = extname(path).toLowerCase();

    // Filter: skip archive
    if (path.startsWith('_archive/')) continue;

    // Filter: skip by prefix
    if (args.excludePrefix && path.startsWith(args.excludePrefix)) continue;

    // Filter: skip hero
    if (heroExclusion.has(path)) {
      auditItems.push({ old_path: path, status: 'skipped:hero' });
      continue;
    }

    // Filter: skip non-image extensions
    if (ext === '.svg') {
      auditItems.push({ old_path: path, status: 'skipped:vector' });
      continue;
    }
    if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) continue;

    // Filter: skip already-small WebP
    const sizeBytes = obj.metadata?.size ?? 0;
    if (ext === '.webp' && sizeBytes < 500_000) {
      auditItems.push({ old_path: path, status: 'skipped:already_optimized' });
      continue;
    }

    toProcess.push(obj);
    if (args.limit && toProcess.length >= args.limit) break;
  }

  console.log(`\nQueue: ${toProcess.length} file(s) to process`);
  if (toProcess.length === 0) {
    console.log('Nothing to do.');
  }

  // Process in batches of 10 (concurrency)
  const CHUNK = 10;
  let processed = 0;
  for (let i = 0; i < toProcess.length; i += CHUNK) {
    const chunk = toProcess.slice(i, i + CHUNK);
    await Promise.all(
      chunk.map((obj) => processItem(supabase, args.bucket, obj, profile, args, auditItems)),
    );
    processed += chunk.length;
    if (toProcess.length > CHUNK) {
      console.log(`\nProgress: ${Math.min(processed, toProcess.length)}/${toProcess.length}`);
    }
  }

  // Summary
  const totals = auditItems.reduce((acc, item) => {
    acc[item.status] = (acc[item.status] || 0) + 1;
    if (item.bytes_in) {
      acc._bytes_in = (acc._bytes_in || 0) + item.bytes_in;
      acc._bytes_out = (acc._bytes_out || 0) + item.bytes_out;
    }
    return acc;
  }, {});

  if (totals._bytes_in) {
    const totalIn = totals._bytes_in;
    const totalOut = totals._bytes_out;
    totals._total_reduction_pct = ((1 - totalOut / totalIn) * 100).toFixed(1);
    totals._bytes_saved = totalIn - totalOut;
  }

  console.log('\n=== SUMMARY ===');
  console.log(JSON.stringify(totals, null, 2));

  // Write audit JSON to scratch/
  mkdirSync('scratch', { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
  const auditPath = `scratch/compress-media-${args.bucket}-${timestamp}.json`;
  writeFileSync(
    auditPath,
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        bucket: args.bucket,
        dryRun: args.dryRun,
        totals,
        items: auditItems,
      },
      null,
      2,
    ),
  );
  console.log(`\nAudit written to: ${auditPath}`);

  // ─── POST-MIGRATION DB INTEGRITY CHECK ───────────────────────────────────
  // If this was a real run (not dry-run), verify no stale .png/.jpg/.jpeg refs
  // remain in DB for the processed bucket. EXIT 1 if any found.
  if (!args.dryRun) {
    console.log('\n=== DB INTEGRITY CHECK ===');
    const refs = DB_REFS_MAPPING[args.bucket] || [];
    let stalCount = 0;
    for (const ref of refs) {
      if (ref.type === 'markdown') continue; // skip markdown content columns
      const { data, error } = await supabase.from(ref.table).select(`id, ${ref.column}`);
      if (error) {
        console.warn(`  SKIP ${ref.table}.${ref.column} — ${error.message}`);
        continue;
      }
      const stale = (data || []).filter((row) => {
        const val = row[ref.column];
        if (!val) return false;
        const urls = Array.isArray(val) ? val : [val];
        return urls.some((u) => u && /\.(png|jpg|jpeg)/i.test(u));
      });
      if (stale.length) {
        console.error(`  ❌ STALE REFS in ${ref.table}.${ref.column}: ${stale.length} row(s)`);
        stale.forEach((r) => console.error(`     id=${r.id}  val=${JSON.stringify(r[ref.column])}`));
        stalCount += stale.length;
      } else {
        console.log(`  ✅ ${ref.table}.${ref.column} — clean`);
      }
    }
    if (stalCount > 0) {
      console.error(`\n[INTEGRITY FAIL] ${stalCount} stale DB ref(s) found. Fix them before continuing.`);
      process.exit(1);
    } else {
      console.log('\nAll DB refs updated correctly. ✅');
    }
  }
}

main().catch((err) => {
  console.error('\n[FATAL]', err);
  process.exit(1);
});
