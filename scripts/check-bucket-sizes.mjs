#!/usr/bin/env node
/**
 * check-bucket-sizes.mjs — Post-apply verifier for Supabase Storage buckets.
 *
 * Verifies that:
 *   - No file exceeds 500 KB (exempt: .svg, .pdf, .gif)
 *   - All files have accepted extensions: .webp, .svg, .pdf, .gif, .ico
 *
 * Usage:
 *   node scripts/check-bucket-sizes.mjs --bucket=product-images
 *
 * Exit codes:
 *   0 — All checks passed.
 *   1 — One or more violations found, or missing required args / env vars.
 *
 * Requirements:
 *   - SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in the environment.
 */

import { createClient } from '@supabase/supabase-js';
import { extname } from 'path';
import { z } from 'zod';

// ─────────────────────────────────────────────
// CLI ARGS SCHEMA
// ─────────────────────────────────────────────
const ArgsSchema = z.object({
  bucket: z.enum(['product-images', 'review-photos', 'client-designs', 'marta-assets']),
});

function parseArgs(argv) {
  const raw = {};
  for (const arg of argv) {
    const [key, val] = arg.replace(/^--/, '').split('=');
    if (key === 'bucket') raw.bucket = val;
  }
  const result = ArgsSchema.safeParse(raw);
  if (!result.success) {
    console.error('\n[ERROR] Invalid arguments:');
    for (const issue of result.error.issues) {
      console.error(`  ${issue.path.join('.')}: ${issue.message}`);
    }
    console.error('\nUsage: node scripts/check-bucket-sizes.mjs --bucket=<bucket>');
    console.error('  bucket must be one of: product-images, review-photos, client-designs, marta-assets');
    process.exit(1);
  }
  return result.data;
}

// ─────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────
const MAX_SIZE_BYTES = 500_000; // 500 KB

/** Extensions that are exempt from the 500 KB size limit. */
const SIZE_EXEMPT_EXTS = new Set(['.svg', '.pdf', '.gif']);

/** Extensions that are accepted after migration (all others = violation). */
const ACCEPTED_EXTS = new Set(['.webp', '.svg', '.pdf', '.gif', '.ico']);

// ─────────────────────────────────────────────
// SUPABASE CLIENT
// ─────────────────────────────────────────────
function createSupabaseClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('[ERROR] Missing required env vars: SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY');
    console.error('  Run with: npx dotenv -e .env -- node scripts/check-bucket-sizes.mjs ...');
    process.exit(1);
  }
  return createClient(url, key);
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
// FORMAT BYTES
// ─────────────────────────────────────────────
function formatBytes(bytes) {
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

// ─────────────────────────────────────────────
// MAIN
// ─────────────────────────────────────────────
async function main() {
  const args = parseArgs(process.argv.slice(2));

  console.log('\n=== check-bucket-sizes.mjs ===');
  console.log(`Bucket: ${args.bucket}`);
  console.log(`Max size: ${formatBytes(MAX_SIZE_BYTES)} (exempt: .svg, .pdf, .gif)`);
  console.log(`Accepted extensions: ${[...ACCEPTED_EXTS].join(', ')}\n`);

  const supabase = createSupabaseClient();

  console.log('[LISTING] Fetching objects...');
  const allObjects = await listAllObjects(supabase, args.bucket);
  console.log(`Found ${allObjects.length} total objects\n`);

  const violations = [];
  const warnings = [];
  const ok = [];

  for (const obj of allObjects) {
    const path = obj.fullPath;

    // Skip _archive/ — those are old files, not subject to post-migration checks
    if (path.startsWith('_archive/')) continue;

    const ext = extname(path).toLowerCase();
    const sizeBytes = obj.metadata?.size ?? 0;

    // Check 1: unaccepted extension
    if (!ACCEPTED_EXTS.has(ext)) {
      violations.push({
        path,
        ext,
        size_bytes: sizeBytes,
        reason: `Unaccepted extension '${ext}' — expected one of [${[...ACCEPTED_EXTS].join(', ')}]`,
      });
      continue;
    }

    // Check 2: file exceeds size limit (only for non-exempt extensions)
    if (!SIZE_EXEMPT_EXTS.has(ext) && sizeBytes > MAX_SIZE_BYTES) {
      violations.push({
        path,
        ext,
        size_bytes: sizeBytes,
        reason: `File too large: ${formatBytes(sizeBytes)} > ${formatBytes(MAX_SIZE_BYTES)}`,
      });
      continue;
    }

    // Size warning for exempt extensions > 2 MB (informational only — not a failure)
    if (SIZE_EXEMPT_EXTS.has(ext) && sizeBytes > 2_097_152) {
      warnings.push({ path, ext, size_bytes: sizeBytes });
    }

    ok.push({ path, ext, size_bytes: sizeBytes });
  }

  // ── Results table ──────────────────────────
  const colW = 60;

  if (violations.length > 0) {
    console.log(`VIOLATIONS (${violations.length}):`);
    console.log('─'.repeat(colW + 20));
    for (const v of violations) {
      const sizeStr = v.size_bytes > 0 ? formatBytes(v.size_bytes) : 'unknown size';
      console.log(`  ❌ ${v.path.padEnd(colW)} ${sizeStr.padStart(10)}  →  ${v.reason}`);
    }
    console.log('');
  }

  if (warnings.length > 0) {
    console.log(`WARNINGS (${warnings.length} large exempt files):`);
    for (const w of warnings) {
      console.log(`  ⚠️  ${w.path.padEnd(colW)} ${formatBytes(w.size_bytes).padStart(10)}`);
    }
    console.log('');
  }

  if (ok.length > 0) {
    console.log(`OK (${ok.length} files passed):`);
    for (const f of ok) {
      console.log(`  ✓  ${f.path.padEnd(colW)} ${formatBytes(f.size_bytes).padStart(10)}`);
    }
    console.log('');
  }

  // ── Summary ───────────────────────────────
  console.log('=== RESULT ===');
  if (violations.length === 0) {
    console.log(`✅  All checks passed. ${ok.length} file(s) OK, ${warnings.length} warning(s).`);
    process.exit(0);
  } else {
    console.log(`❌  ${violations.length} violation(s) found. Run compress-media.mjs to fix them.`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\n[FATAL]', err);
  process.exit(1);
});
