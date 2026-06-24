// ─────────────────────────────────────────────────────────────────────
//  STEP 2 — WRITE.  The 20/80 rule, made literal.
//
//   • 80% (the body) is written ONCE, per audience, in config.json. It never
//     changes per lead — so it costs $0 and stays perfectly on-brand.
//   • 20% (the opener) is the ONLY part the AI writes per lead: one specific,
//     true line that proves you looked at THEIR business. One cheap Haiku call.
//
//  Hard rule — SPECIFIC OR SKIP: a generic opener is worse than none, so if
//  the AI can't find anything specific to say, we skip the lead.
//
//  In dry-run we don't call Claude — we build the opener from the lead's real
//  facts so you can read the exact email it would send, with no key, for free.
// ─────────────────────────────────────────────────────────────────────

import Anthropic from '@anthropic-ai/sdk';
import { getEnv, getConfig, isDryRun } from '../config.js';
import { withRetry } from '../retry.js';
import type { Lead, GeneratedEmail, SegmentConfig } from '../types.js';

// Cheap + fast — the opener is short and structured, perfect for Haiku.
const MODEL = 'claude-haiku-4-5-20251001';

let _client: Anthropic | null = null;
function client(): Anthropic {
  if (_client) return _client;
  _client = new Anthropic({ apiKey: getEnv().ANTHROPIC_API_KEY });
  return _client;
}

export async function writeEmail(lead: Lead): Promise<GeneratedEmail> {
  const config = getConfig();
  const segment = config.segments[lead.segment ?? config.default_segment];

  const { opener, is_specific } = isDryRun()
    ? fixtureOpener(lead, config.sender.name, config.sender.company)
    : await generateOpener(lead, segment);

  // Assemble the full email: drop the opener into the pre-written body.
  const subject = fill(segment.subject_template, lead, config.sender, opener);
  const body = fill(segment.body_template, lead, config.sender, opener);

  return { subject, body, opener, is_specific };
}

// --- The AI call (live runs only) ----------------------------------------

/**
 * Builds the system prompt — the AI's identity for this message.
 *
 * This is the "persona spine" from the-system/1-persona-spine.md, but FILLED
 * FROM config.json so it's fully yours: who you are, what you offer, and —
 * critically — YOUR VOICE. When the onboarding/Settings UI collects your brand
 * voice, it writes config.voice, and this prompt changes with it. The only
 * fixed parts are the quality guardrails (the never-fabricate rule, the hooks,
 * the word cap) — those stay because they're what keep the output credible.
 */
function buildSystemPrompt(segment: SegmentConfig): string {
  const { sender, customer, voice } = getConfig();
  const words = voice.words_we_use.length ? voice.words_we_use.join('; ') : 'n/a';
  const avoid = [...voice.avoid_words, 'amazing', 'game-changing', 'revolutionary', 'best-in-class'];

  // Opener length + your optional guidance — both come from Settings → The Barista.
  const lengthRule = {
    short: '1 sentence, ~20-30 words',
    medium: '1-2 sentences, ~35-50 words',
    long: '2-3 sentences, ~55-75 words',
  }[voice.opener_length ?? 'short'];
  const extra = voice.guidance && voice.guidance.trim()
    ? `\n\n## EXTRA GUIDANCE FROM YOU (follow this — but never at the cost of the rules above)\n${voice.guidance.trim()}`
    : '';

  return `You are ${sender.name}, ${sender.role} at ${sender.company}. You write short, personal cold outreach to ${customer}.

## WHAT YOU OFFER
${sender.what_you_do}. The one outcome you create for them: ${sender.core_outcome}.
(You sell the outcome, never a feature list.)

## YOUR VOICE (this is you — match it exactly)
${voice.description}
- Words/labels you use: ${words}
- Never use these words: ${avoid.join(', ')}.

## YOUR TASK RIGHT NOW
Write ONLY the opening line(s) of the email — the one personalized part. The rest of the
email body is already written, so do NOT pitch or close; just open in a way that hands off
naturally to a next paragraph about their pain.

Pick ONE opening style:
- HOOK A — Specific Observation: lead with a real, verifiable detail (their Google rating,
  their review count, their city, their category). Connection through recognition.
- HOOK B — Provocative Question: a question that makes them do quick mental math about money
  they're leaving on the table, specific to their type of business.

## THIS AUDIENCE
${segment.hook_guidance}${extra}

## ABSOLUTE RULES
- NEVER fabricate. Use ONLY the facts you're given about this lead. If a fact isn't listed,
  don't reference it.
- Be specific to THEM. "I love your work" is banned. "Your 4.9 across 300+ reviews" is the bar.
- Warm, peer-to-peer, confident. No hedging ("if that sounds useful", "feel free to").
- ${lengthRule}. Say who you are (your name + company) once, briefly.

Return JSON only, no markdown:
{ "opener": "...", "hook": "A" | "B", "fact_used": "the specific fact you anchored on", "is_specific": true | false }
Set "is_specific": false ONLY if you genuinely had nothing specific to anchor on.`;
}

async function generateOpener(
  lead: Lead,
  segment: SegmentConfig,
): Promise<{ opener: string; is_specific: boolean }> {
  const system = buildSystemPrompt(segment);

  const user = `Write the opener for this business.

Business: ${lead.business_name}
Type/category: ${lead.category ?? 'unknown'}
Location: ${[lead.city, lead.state].filter(Boolean).join(', ') || 'unknown'}
Google rating: ${lead.rating ?? 'n/a'}${lead.reviews_count ? ` (${lead.reviews_count} reviews)` : ''}`;

  return withRetry(
    async () => {
      const resp = await client().messages.create({
        model: MODEL,
        max_tokens: 300,
        temperature: 0.7,
        system,
        messages: [{ role: 'user', content: user }],
      });
      const text = resp.content.find((b) => b.type === 'text');
      if (!text || text.type !== 'text') throw new Error('Claude returned no text.');
      const parsed = parseOpenerJson(text.text);
      if (!parsed.opener) throw new Error('Claude returned an empty opener.');
      return { opener: parsed.opener.trim(), is_specific: parsed.is_specific !== false };
    },
    { maxRetries: 2, baseDelayMs: 1500, label: 'claude:opener' },
  );
}

// --- Dry-run opener: real facts, no API call -----------------------------

/**
 * Builds a believable opener from the lead's actual data so the printed email
 * looks like the real thing — without calling (or paying) Claude. We only ever
 * reference facts we truly have, mirroring the never-fabricate rule.
 */
function fixtureOpener(lead: Lead, name: string, company: string): { opener: string; is_specific: boolean } {
  const where = lead.city ? ` in ${lead.city}` : '';

  if (lead.rating && lead.reviews_count) {
    return {
      opener: `Hi — ${name} here from ${company}. Your ${lead.rating} stars across ${lead.reviews_count} reviews${where} jumped out at me; that kind of reputation is hard to fake.`,
      is_specific: true,
    };
  }
  if (lead.category) {
    return {
      opener: `Hi — ${name} here from ${company}. I came across ${lead.business_name} while looking at ${lead.category.toLowerCase()}s${where}, and a couple things stood out.`,
      is_specific: true,
    };
  }
  // Nothing specific to say → caller will skip (specific-or-skip).
  return { opener: '', is_specific: false };
}

// --- Template fill -------------------------------------------------------

function fill(
  template: string,
  lead: Lead,
  sender: ReturnType<typeof getConfig>['sender'],
  opener: string,
): string {
  return template
    .replaceAll('{{opener}}', opener)
    .replaceAll('{{business_name}}', lead.business_name)
    .replaceAll('{{city}}', lead.city ?? '')
    .replaceAll('{{signature}}', sender.signature)
    .replaceAll('{{physical_address}}', sender.physical_address)
    .replaceAll('{{unsubscribe_line}}', sender.unsubscribe_line)
    .trim();
}

function stripFences(text: string): string {
  return text.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/i, '').trim();
}

/**
 * Parse the model's JSON reply, tolerating code fences or stray prose around it.
 * Tries a clean parse first, then falls back to the first balanced {...} block.
 */
function parseOpenerJson(raw: string): { opener?: string; is_specific?: boolean } {
  const stripped = stripFences(raw);
  try {
    return JSON.parse(stripped);
  } catch {
    const start = stripped.indexOf('{');
    const end = stripped.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(stripped.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
    throw new Error('Claude returned text we could not parse as JSON.');
  }
}
