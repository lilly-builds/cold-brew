// ─────────────────────────────────────────────────────────────────────
//  Loads two things and checks them before the pipeline starts:
//   1. Secrets   → from .env       (keys; never committed)
//   2. Your setup → from config.json (your business; rides in the repo)
//  If anything's missing, we fail loudly here with a friendly message
//  instead of halfway through a run.
// ─────────────────────────────────────────────────────────────────────

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import type { Config } from './types.js';

dotenv.config();

// Repo root = one level up from /src
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// --- Secrets (.env) ------------------------------------------------------

const envSchema = z.object({
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  APIFY_API_KEY: z.string().min(1).optional(),
  GMAIL_ADDRESS: z.string().email().optional(),
  GMAIL_APP_PASSWORD: z.string().min(1).optional(),
  DRY_RUN: z.string().default('true').transform((v) => v !== 'false'),
});

export type Env = z.infer<typeof envSchema>;

let _env: Env | null = null;

export function getEnv(): Env {
  if (_env) return _env;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  • ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Your .env has a problem:\n${lines.join('\n')}`);
  }
  _env = parsed.data;
  return _env;
}

/** Command-line flag --dry-run also forces dry-run on, even if .env says false. */
export function isDryRun(): boolean {
  if (process.argv.includes('--dry-run')) return true;
  return getEnv().DRY_RUN;
}

// --- Your setup (config.json) -------------------------------------------

const segmentSchema = z.object({
  name: z.string(),
  match: z.array(z.string()),
  hook_guidance: z.string(),
  subject_template: z.string(),
  body_template: z.string(),
});

const configSchema = z.object({
  sender: z.object({
    name: z.string(),
    role: z.string(),
    company: z.string(),
    from_email: z.string().email(),
    what_you_do: z.string(),
    core_outcome: z.string(),
    cta: z.string(),
    signature: z.string(),
    physical_address: z.string(),
    unsubscribe_line: z.string(),
  }),
  customer: z.string(),
  voice: z.object({
    description: z.string(),
    words_we_use: z.array(z.string()),
    avoid_words: z.array(z.string()),
    opener_length: z.enum(['short', 'medium', 'long']).optional(),
    guidance: z.string().optional(),
  }),
  find: z.object({
    apify: z.object({
      actor_id: z.string(),
      input: z.record(z.unknown()),
    }),
    max_leads_per_run: z.number().int().positive(),
  }),
  sending: z.object({
    daily_cap: z.number().int().positive(),
    warmup: z.object({
      start: z.number().int().positive(),
      step: z.number().int().nonnegative(),
      max: z.number().int().positive(),
    }),
    warmup_enabled: z.boolean().optional(),
  }),
  default_segment: z.string(),
  segments: z.record(segmentSchema),
  paused: z.boolean().optional(),
});

let _config: Config | null = null;

export function getConfig(): Config {
  if (_config) return _config;

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(join(ROOT, 'config.json'), 'utf8'));
  } catch {
    throw new Error(
      'Could not read config.json. Copy config.example.json to config.json and fill in your business.',
    );
  }

  const parsed = configSchema.safeParse(raw);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  • ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Your config.json has a problem:\n${lines.join('\n')}`);
  }

  // The default segment must actually exist.
  if (!parsed.data.segments[parsed.data.default_segment]) {
    throw new Error(
      `config.json: default_segment "${parsed.data.default_segment}" isn't in your segments list.`,
    );
  }

  _config = parsed.data;
  return _config;
}

export const paths = {
  root: ROOT,
  leads: join(ROOT, 'data', 'leads.json'),
  fixtures: join(ROOT, 'data', 'fixtures.json'),
  suppressed: join(ROOT, 'data', 'suppressed.json'),
};
