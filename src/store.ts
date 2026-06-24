// ─────────────────────────────────────────────────────────────────────
//  The "database" is a single file: data/leads.json.
//  "Secrets hide, data rides" — this file is committed to YOUR private
//  repo, so your list and who-you've-emailed travels with the runner.
//  No Postgres, no Supabase, no bill. A flat file is plenty for v1.
// ─────────────────────────────────────────────────────────────────────

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { paths } from './config.js';
import type { Lead } from './types.js';

/** Load every lead we've ever touched. Empty list if the file doesn't exist yet. */
export function loadLeads(): Lead[] {
  if (!existsSync(paths.leads)) return [];
  try {
    const data = JSON.parse(readFileSync(paths.leads, 'utf8'));
    return Array.isArray(data) ? (data as Lead[]) : [];
  } catch {
    console.warn('  ⚠ leads.json was unreadable — starting from an empty list.');
    return [];
  }
}

/**
 * Emails (or whole domains) you never want contacted again — the honest way to
 * honor a "reply STOP". List one address or domain per line in data/suppressed.json
 * (a JSON array of strings). Returns a lowercase set holding every listed address
 * AND its domain, so suppressing "annoyed.com" blocks everyone there. Lines starting
 * with // are treated as comments. Empty set if the file is missing or unreadable.
 */
export function loadSuppressed(): Set<string> {
  const out = new Set<string>();
  if (!existsSync(paths.suppressed)) return out;
  try {
    const data = JSON.parse(readFileSync(paths.suppressed, 'utf8'));
    if (!Array.isArray(data)) return out;
    for (const raw of data) {
      const entry = String(raw ?? '').trim().toLowerCase();
      if (!entry || entry.startsWith('//') || entry.startsWith('#')) continue;
      out.add(entry);
      const at = entry.indexOf('@');
      if (at >= 0) out.add(entry.slice(at + 1)); // also block the whole domain
    }
  } catch {
    console.warn('  ⚠ suppressed.json was unreadable — ignoring it (no one suppressed).');
  }
  return out;
}

/** Save the full list back to disk (pretty-printed so it's easy to eyeball). */
export function saveLeads(leads: Lead[]): void {
  mkdirSync(dirname(paths.leads), { recursive: true });
  writeFileSync(paths.leads, JSON.stringify(leads, null, 2) + '\n', 'utf8');
}

/**
 * Merge freshly-found leads into the stored list WITHOUT creating duplicates.
 * A business already on file (same id, or same email) is left untouched —
 * we never email the same place twice. Returns only the genuinely new ones.
 */
export function addNewLeads(existing: Lead[], found: Lead[]): { merged: Lead[]; fresh: Lead[] } {
  const seenIds = new Set(existing.map((l) => l.id));
  const seenEmails = new Set(
    existing.map((l) => l.email?.toLowerCase()).filter(Boolean) as string[],
  );

  const fresh: Lead[] = [];
  for (const lead of found) {
    const dupId = seenIds.has(lead.id);
    const dupEmail = lead.email ? seenEmails.has(lead.email.toLowerCase()) : false;
    if (dupId || dupEmail) continue;

    fresh.push(lead);
    seenIds.add(lead.id);
    if (lead.email) seenEmails.add(lead.email.toLowerCase());
  }

  return { merged: [...existing, ...fresh], fresh };
}
