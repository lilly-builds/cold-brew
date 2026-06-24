// ─────────────────────────────────────────────────────────────────────
//  LIVE SMOKE TEST — proves the three real-world wires actually work:
//     1. Apify   really finds businesses (and their emails)
//     2. Claude  really writes the opener
//     3. Gmail   really sends, from your app password
//
//  SAFE BY DESIGN: the one email it sends goes to YOUR OWN inbox
//  (GMAIL_ADDRESS, or SMOKE_TO if set) — never to a real business.
//  It makes real API calls and spends a few cents. Run it once.
//
//     npm run smoke
// ─────────────────────────────────────────────────────────────────────

// This test is always live, no matter what .env says. Set before anything
// reads config (dotenv won't override an already-set value).
process.env.DRY_RUN = 'false';

const { getEnv, getConfig } = await import('../src/config.js');
const { findLeads } = await import('../src/steps/find-leads.js');
const { writeEmail } = await import('../src/steps/write-email.js');
const { sendEmail } = await import('../src/steps/send-email.js');

const line = '─'.repeat(64);

async function main(): Promise<void> {
  const env = getEnv();
  const toSelf = process.env.SMOKE_TO || env.GMAIL_ADDRESS;

  console.log('\n╔══════════════════════════════════════════════════════════════╗');
  console.log('║  LIVE SMOKE TEST — real calls, a few cents, sends to yourself  ║');
  console.log('╚══════════════════════════════════════════════════════════════╝');

  // Fail early with a clear message if a key is missing.
  for (const [name, val] of [
    ['ANTHROPIC_API_KEY', env.ANTHROPIC_API_KEY],
    ['APIFY_API_KEY', env.APIFY_API_KEY],
    ['GMAIL_ADDRESS', env.GMAIL_ADDRESS],
    ['GMAIL_APP_PASSWORD', env.GMAIL_APP_PASSWORD],
  ] as const) {
    if (!val) throw new Error(`${name} is missing from .env — add it and re-run.`);
  }

  // ── WIRE 1: Apify finds businesses + emails ──────────────────────────
  console.log(`\n${line}\n  WIRE 1 · APIFY — finding businesses (actor: ${getConfig().find.apify.actor_id})`);
  const leads = await findLeads();
  const withEmail = leads.filter((l) => l.email);
  console.log(`  ✓ found ${leads.length}, of which ${withEmail.length} have an email`);
  if (leads[0]) {
    console.log('  first result (so we can see the real field shape):');
    console.log('    ' + JSON.stringify({ name: leads[0].business_name, email: leads[0].email, rating: leads[0].rating, reviews: leads[0].reviews_count, city: leads[0].city }));
  }
  if (withEmail.length === 0) {
    throw new Error('Apify returned businesses but no emails — we need to inspect the actor output fields before going further.');
  }

  // ── WIRE 2: Claude writes the opener ─────────────────────────────────
  const lead = withEmail[0];
  console.log(`\n${line}\n  WIRE 2 · CLAUDE — writing the opener for "${lead.business_name}"`);
  const email = await writeEmail(lead);
  console.log(`  ✓ opener: ${email.opener}`);
  if (!email.is_specific) console.log('  ⚠ model judged this not specific enough (would normally skip).');

  // ── WIRE 3: Gmail sends — to YOU, not the business ───────────────────
  console.log(`\n${line}\n  WIRE 3 · GMAIL — sending the test to ${toSelf} (NOT to ${lead.email})`);
  const testLead = {
    ...lead,
    email: toSelf, // redirect to your own inbox — this is a test
    email_subject: `[SMOKE TEST] ${email.subject}`,
    email_body: `(This is a live smoke test. The real lead was ${lead.business_name} <${lead.email}>.)\n\n${email.body}`,
  };
  await sendEmail(testLead);
  console.log('  ✓ sent — check your inbox');

  console.log(`\n${line}\n  ALL THREE WIRES LIVE ✅  — Apify, Claude, Gmail all confirmed.\n${line}\n`);
}

main().catch((err) => {
  console.error('\n✗ Smoke test failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
