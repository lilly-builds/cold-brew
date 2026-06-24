// ─────────────────────────────────────────────────────────────────────
//  STEP 1 — FIND.  Apify goes out and discovers real businesses that match
//  your ICP (Google Maps), plus their email where it can get one.
//  The whole point of this tool: it FINDS the leads. You don't upload a list.
//
//  In dry-run we skip the network entirely and use data/fixtures.json,
//  so `npm run dry-run` works with no keys and costs nothing.
// ─────────────────────────────────────────────────────────────────────

import { readFileSync } from 'node:fs';
import { getEnv, getConfig, isDryRun, paths } from '../config.js';
import { withRetry } from '../retry.js';
import type { Lead } from '../types.js';

/** What we accept back from a finder — loose, because actors vary. */
interface RawBusiness {
  placeId?: string;
  title?: string;
  name?: string;
  categoryName?: string;
  category?: string;
  city?: string;
  state?: string;
  website?: string;
  url?: string;
  email?: string;
  emails?: string[];
  totalScore?: number;
  rating?: number;
  reviewsCount?: number;
}

export async function findLeads(): Promise<Lead[]> {
  const config = getConfig();
  const limit = config.find.max_leads_per_run;

  const raw = isDryRun() ? readFixtures() : await runApify();
  const businesses = raw.slice(0, limit);

  console.log(`  found ${businesses.length} business${businesses.length === 1 ? '' : 'es'}`);
  return businesses.map(toLead);
}

// --- Dry run: read sample businesses from disk ---------------------------

function readFixtures(): RawBusiness[] {
  console.log('  [dry-run] using sample businesses from data/fixtures.json (no Apify call)');
  try {
    const data = JSON.parse(readFileSync(paths.fixtures, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    console.warn('  ⚠ could not read data/fixtures.json — returning none.');
    return [];
  }
}

// --- Live: run the configured Apify actor --------------------------------

async function runApify(): Promise<RawBusiness[]> {
  const token = getEnv().APIFY_API_KEY;
  if (!token) throw new Error('APIFY_API_KEY is missing from .env — needed to find leads live.');

  const { actor_id, input } = getConfig().find.apify;
  // run-sync-get-dataset-items: start the actor, wait, return its results in one call.
  // The token rides in the Authorization header (never the URL) so it can't leak into logs.
  const url =
    `https://api.apify.com/v2/acts/${encodeURIComponent(actor_id)}` +
    `/run-sync-get-dataset-items`;

  return withRetry(
    async () => {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(input),
        // The contact-details actor crawls websites for emails — give it room, but
        // never hang forever (the sync endpoint itself caps at ~5 min).
        signal: AbortSignal.timeout(290_000),
      });
      if (!resp.ok) {
        throw new Error(`Apify ${actor_id} returned ${resp.status}: ${await resp.text()}`);
      }
      const items = (await resp.json()) as RawBusiness[];
      return Array.isArray(items) ? items : [];
    },
    { maxRetries: 2, baseDelayMs: 2000, label: `apify:${actor_id}` },
  );
}

// --- Normalize whatever the finder gave us into our Lead shape -----------

function toLead(b: RawBusiness): Lead {
  const business_name = (b.title ?? b.name ?? 'Unknown business').trim();
  const city = b.city ?? null;
  const email = b.email ?? b.emails?.[0] ?? null;

  return {
    id: makeId(b.placeId, business_name, city),
    business_name,
    category: b.categoryName ?? b.category ?? null,
    city,
    state: b.state ?? null,
    website: b.website ?? b.url ?? null,
    email,
    rating: b.totalScore ?? b.rating ?? null,
    reviews_count: b.reviewsCount ?? null,
    segment: detectSegment(b.categoryName ?? b.category ?? ''),
    opener: null,
    email_subject: null,
    email_body: null,
    status: email ? 'found' : 'skipped_no_email',
    found_at: new Date().toISOString(),
    sent_at: null,
    last_error: null,
  };
}

/** Stable, human-readable id so re-runs never duplicate a business. */
function makeId(placeId: string | undefined, name: string, city: string | null): string {
  if (placeId) return placeId;
  const slug = `${name}-${city ?? ''}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug || `lead-${Math.abs(hash(name))}`;
}

/** Match a business category to one of your audience segments. */
function detectSegment(category: string): string {
  const config = getConfig();
  const cat = category.toLowerCase();
  for (const [id, seg] of Object.entries(config.segments)) {
    if (seg.match.some((kw) => cat.includes(kw.toLowerCase()))) return id;
  }
  return config.default_segment;
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}
