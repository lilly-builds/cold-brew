// ─────────────────────────────────────────────────────────────────────
//  THE MAIN LOOP.  One run = one pass of your outbound function:
//
//     FIND  →  WRITE  →  SEND  →  SAVE
//
//  Run it by hand to test, or let GitHub Actions run it on a schedule so it
//  works 24/7 without you. Start with:  npm run dry-run
// ─────────────────────────────────────────────────────────────────────

import { getConfig, isDryRun } from './config.js';
import { loadLeads, saveLeads, addNewLeads, loadSuppressed } from './store.js';
import { findLeads } from './steps/find-leads.js';
import { writeEmail } from './steps/write-email.js';
import { sendEmail } from './steps/send-email.js';
import type { Lead, Config } from './types.js';

async function main(): Promise<void> {
  const config = getConfig();
  const dry = isDryRun();

  banner(dry, config.sender.company);

  // Master switch — "the pot's off the heat." Flipped from the UI (The Steep).
  // We stop before finding/sending anything so a paused brew costs nothing.
  if (config.paused) {
    console.log('  ⏸  Paused — the pot is off the heat. Flip it back on in Settings → The Steep.\n');
    return;
  }

  // 1. FIND — discover businesses, merge into our list without duplicates.
  console.log('STEP 1 · FIND');
  const found = await findLeads();
  const stored = loadLeads();
  const { merged, fresh } = addNewLeads(stored, found);
  console.log(`  ${fresh.length} new (skipping ${found.length - fresh.length} already on file)\n`);

  // The work queue is every lead still waiting for outreach — both the ones we
  // just found AND any held back by the cap on previous runs.
  const queue = merged.filter((l) => l.status === 'found');

  // Warm-up cap: only work the first N this run. Protects your sending
  // reputation — you ramp volume up gradually, never blast.
  const cap = effectiveCap(config, merged);
  const todays = queue.slice(0, cap);
  const held = queue.length - todays.length;
  const warmNote = config.sending.warmup_enabled === false ? '' : ' (warm-up ramp)';
  if (held > 0) console.log(`  cap ${cap}/run${warmNote} → holding ${held} for next run\n`);

  // 2+3. WRITE + SEND, one lead at a time.
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  // Anyone you've opted out (data/suppressed.json) — never write or send to them.
  const suppressed = loadSuppressed();

  for (const lead of todays) {
    // Honor opt-outs before we spend a Claude call: skip this address or its domain.
    const addr = lead.email ? lead.email.toLowerCase() : '';
    const at = addr.indexOf('@');
    const domain = at >= 0 ? addr.slice(at + 1) : '';
    if (addr && (suppressed.has(addr) || (domain && suppressed.has(domain)))) {
      lead.status = 'skipped_suppressed';
      skipped++;
      console.log(`STEP 2 · WRITE  · ${lead.business_name}\n  ↳ on your suppression list — skipped\n`);
      continue;
    }

    console.log(`STEP 2 · WRITE  · ${lead.business_name}`);
    try {
      const email = await writeEmail(lead);

      // Specific-or-skip: no real hook → don't send something generic.
      if (!email.is_specific || !email.opener) {
        lead.status = 'skipped_no_hook';
        skipped++;
        console.log('  ↳ nothing specific to say — skipped\n');
        continue;
      }

      lead.opener = email.opener;
      lead.email_subject = email.subject;
      lead.email_body = email.body;
      lead.status = 'personalized';

      console.log('STEP 3 · SEND');
      await sendEmail(lead);
      lead.status = 'sent';
      lead.sent_at = new Date().toISOString();
      sent++;
      console.log(dry ? '  ↳ (dry-run, nothing sent)\n' : '  ↳ sent\n');
    } catch (err) {
      lead.status = 'failed';
      lead.last_error = err instanceof Error ? err.message : String(err);
      failed++;
      console.log(`  ✗ ${lead.last_error}\n`);
    }
  }

  // 4. SAVE — write the whole list back. This is the only state we keep.
  saveLeads(merged);

  // Count the leads we found this run but couldn't reach (no email address).
  const noEmail = fresh.filter((l) => l.status === 'skipped_no_email').length;

  summary({
    found: found.length,
    fresh: fresh.length,
    sent,
    skipped: skipped + noEmail,
    held,
    failed,
    total: merged.length,
    dry,
  });
}

/**
 * How many to actually send this run. With warm-up on (the default), start small
 * and step up by each distinct day we've already sent on — but NEVER above your
 * daily cap. So a brand-new sender eases in instead of blasting on day one, and
 * the cap is always a hard ceiling. Turn warm-up off to send the full cap every run.
 */
function effectiveCap(config: Config, leads: Lead[]): number {
  const dailyCap = config.sending.daily_cap;
  if (config.sending.warmup_enabled === false) return dailyCap;
  const { start, step } = config.sending.warmup;
  const sentDays = new Set(
    leads.filter((l) => l.status === 'sent' && l.sent_at).map((l) => l.sent_at!.slice(0, 10)),
  );
  const ramped = start + step * sentDays.size;
  return Math.max(1, Math.min(dailyCap, ramped));
}

// --- Pretty console output ----------------------------------------------

function banner(dry: boolean, company: string): void {
  console.log('\n╔══════════════════════════════════════════════════════════════╗');
  console.log(`║  Outreach Engine — ${company}`.padEnd(63) + '║');
  console.log(
    `║  mode: ${dry ? 'DRY RUN (prints emails, sends nothing)' : 'LIVE (really sending)'}`.padEnd(63) +
      '║',
  );
  console.log('╚══════════════════════════════════════════════════════════════╝\n');
}

function summary(s: {
  found: number;
  fresh: number;
  sent: number;
  skipped: number;
  held: number;
  failed: number;
  total: number;
  dry: boolean;
}): void {
  console.log('─'.repeat(64));
  console.log('  SUMMARY');
  console.log(`    found this run : ${s.found}  (${s.fresh} new)`);
  console.log(`    ${s.dry ? 'would send' : 'sent     '}     : ${s.sent}`);
  console.log(`    skipped        : ${s.skipped}  (no email, no specific hook, or opted out)`);
  console.log(`    held for later : ${s.held}  (warm-up cap)`);
  console.log(`    failed         : ${s.failed}`);
  console.log(`    leads on file  : ${s.total}  → data/leads.json`);
  console.log('─'.repeat(64));
  if (s.dry) {
    console.log('  Looks good? Set DRY_RUN=false in .env and run `npm start` to go live.');
  }
  console.log('');
}

main().catch((err) => {
  console.error('\n✗ Run stopped:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
