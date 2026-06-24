// ─────────────────────────────────────────────────────────────────────
//  STEP 3 — SEND.  Goes out from YOUR own Gmail / Google Workspace using an
//  "app password" (a 16-char spare key) over plain SMTP. No third-party
//  sending service, no monthly fee, your real address, your reputation.
//
//  Plain-text on purpose: cold email lands better when it looks like a person
//  typed it, not a marketing blast.
//
//  In dry-run we NEVER connect and NEVER send — we just print the full email
//  so you can read exactly what would have gone out.
// ─────────────────────────────────────────────────────────────────────

import nodemailer, { type Transporter } from 'nodemailer';
import { getEnv, getConfig, isDryRun } from '../config.js';
import { withRetry } from '../retry.js';
import type { Lead } from '../types.js';

let _transport: Transporter | null = null;

function transport(): Transporter {
  if (_transport) return _transport;
  const env = getEnv();
  if (!env.GMAIL_ADDRESS || !env.GMAIL_APP_PASSWORD) {
    throw new Error(
      'GMAIL_ADDRESS and GMAIL_APP_PASSWORD must be set in .env to send live. ' +
        'Create an app password at myaccount.google.com → Security → App passwords.',
    );
  }
  _transport = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: env.GMAIL_ADDRESS, pass: env.GMAIL_APP_PASSWORD },
  });
  return _transport;
}

/**
 * Sends one email. In dry-run, prints it and returns without touching the network.
 * Throws on a real send failure so the caller can mark the lead 'failed'.
 */
export async function sendEmail(lead: Lead): Promise<void> {
  if (!lead.email) throw new Error('No email address on this lead.');
  if (!lead.email_subject || !lead.email_body) throw new Error('Email not written yet.');

  if (isDryRun()) {
    printPreview(lead);
    return;
  }

  const { sender } = getConfig();
  await withRetry(
    () =>
      transport().sendMail({
        from: `${sender.name} <${getEnv().GMAIL_ADDRESS}>`,
        to: lead.email!,
        subject: lead.email_subject!,
        text: lead.email_body!,
      }),
    { maxRetries: 2, baseDelayMs: 2000, label: `send:${lead.business_name}` },
  );
}

function printPreview(lead: Lead): void {
  const line = '─'.repeat(64);
  console.log(`\n${line}`);
  console.log(`  ✉  TO:      ${lead.email}   (${lead.business_name})`);
  console.log(`     SUBJECT: ${lead.email_subject}`);
  console.log(line);
  console.log(
    lead
      .email_body!.split('\n')
      .map((l) => '  ' + l)
      .join('\n'),
  );
  console.log(line);
}
