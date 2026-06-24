// ─────────────────────────────────────────────────────────────────────
//  TASTE TEST — a dry-run preview for the UI.
//
//  This is what powers the "Taste test" / "Dry run" buttons in the app. It
//  runs the real FIND → WRITE steps in DRY-RUN mode (sample businesses, no
//  Apify call, no Claude call, no send, no keys needed) and prints the drafted
//  emails as JSON so the server can hand them straight to the screen.
//
//  Always dry. There is no live-send path here — a UI button must never send.
//  Run by the app via:  tsx src/preview.ts --dry-run
// ─────────────────────────────────────────────────────────────────────

// The pipeline steps chatter to the console; silence it so stdout is pure JSON.
const _noop = () => {};
console.log = _noop;
console.warn = _noop;
console.info = _noop;

import { getConfig } from './config.js';
import { findLeads } from './steps/find-leads.js';
import { writeEmail } from './steps/write-email.js';

interface Preview {
  business: string;
  city: string | null;
  subject: string;
  opener: string;
  body: string;
}

async function main(): Promise<void> {
  const config = getConfig();

  // FIND (dry → data/fixtures.json), capped the same way a real run would be.
  const found = await findLeads();
  const cap = config.sending.daily_cap;

  const previews: Preview[] = [];
  let skipped = 0;

  for (const lead of found.slice(0, cap)) {
    if (lead.status === 'skipped_no_email') {
      skipped++;
      continue;
    }
    const email = await writeEmail(lead); // dry → opener built from real facts
    if (!email.is_specific || !email.opener) {
      skipped++; // specific-or-skip
      continue;
    }
    previews.push({
      business: lead.business_name,
      city: lead.city,
      subject: email.subject,
      opener: email.opener,
      body: email.body,
    });
  }

  // The ONLY thing we write to real stdout — the server JSON.parses this.
  process.stdout.write(JSON.stringify({ leads: previews, skipped, found: found.length }));
}

main().catch((err) => {
  process.stderr.write(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
