# Cold Brew (outreach-engine) — guide for Claude

This repo is a **clone-and-run AI cold-outreach app** for non-technical solo founders.
One pass of the engine does: **FIND** real businesses → **WRITE** a personalized email in
the user's voice → **SEND** it from their own Gmail → **SAVE** state. It runs by hand, or
24/7 on a free GitHub Actions cron. A local web app ("Cold Brew ☕") wraps setup so the
user never touches a file or the terminal.

> Note: the folder is `outreach-engine`; the product/brand is **Cold Brew**.

## The two halves

| Path | What it is |
|---|---|
| `src/` | The **engine** (TypeScript, run via `tsx`). The pipeline + its steps. |
| `app/` | The **face** — an Express server (`app/server.js`) + a no-build vanilla UI (`app/public/{index.html,app.js,styles.css}`). |
| `the-system/`, `examples/`, `START-HERE.md` | The **prompt system** the engine is distilled from — the persona-spine + per-segment pattern, kept as docs. |

## The engine (`src/`)

- `run.ts` — the main loop: FIND → WRITE → SEND → SAVE. Honors `config.paused` (early-exit)
  and a warm-up ramp (`effectiveCap`). Entry: `npm run dry-run` / `npm start`.
- `steps/find-leads.ts` — Apify (Google-Maps-with-contact-details actor) finds businesses +
  emails. Dry-run reads `data/fixtures.json` instead (no key, no cost).
- `steps/write-email.ts` — the **20/80 rule**: the AI (Claude Haiku) writes ONLY the opener
  (the 20% personalized line); the 80% body is a per-segment template in `config.json`.
  Opener length + extra guidance come from `config.voice.opener_length` / `config.voice.guidance`.
- `steps/send-email.ts` — Gmail app-password SMTP (nodemailer), plain text.
- `store.ts` — `data/leads.json` is the whole "database" (a flat file). Dedups by id + email.
  `loadSuppressed()` reads `data/suppressed.json` (emails/domains to never contact) so `run.ts`
  can honor opt-outs (`skipped_suppressed`). Ships as `data/suppressed.example.json`.
  **Both `data/leads.json` and `data/suppressed.json` are gitignored** (they hold real prospect
  emails); the committed `*.example.json` files document the shape. The 24/7 workflow force-adds
  `leads.json` to persist state in a private fork — never make that fork public.
- `config.ts` — loads + zod-validates `.env` (secrets) and `config.json` (the business).
- `preview.ts` — a DRY-run preview for the UI's "taste test" (never sends).
- `retry.ts` — retry-with-backoff for flaky network/API calls.

## The face (`app/`)

- `app/server.js` — Express on `127.0.0.1:4317` (loopback only). Endpoints:
  `/api/state` (read config/leads/connected), `/api/connect` (save a key into `.env`),
  `/api/config` (deep-merge a partial patch into `config.json`), `/api/upload`,
  `/api/run` (spawn the dry-run preview). Start: `npm run app`.
- `app/public/app.js` — one vanilla component (`App.state` + `render()` + delegated
  listeners). Onboarding wizard + dashboard (Home / The Pot / Guide / Settings). Desktop
  (1280×872 framed card) and a mobile layout below 760px. `onboarded` is persisted to
  `localStorage` so a return visit lands on the dashboard, not the wizard.

## The core pattern (keep it intact)

**Persona spine (invariant) + segment module (per audience) + this lead's facts → an opener.**
The AI writes the opener; the body is a fixed, on-brand template. Compose, don't rewrite.
When adding a customer type, add a *segment* to `config.json` — don't fork the spine.

## Conventions that are load-bearing

- **Honesty is a feature.** The "never fabricate facts" rule in the prompt is what keeps cold
  outreach credible. Don't weaken it. Openers anchor on a real, verifiable detail or skip
  (specific-or-skip).
- **Secrets hide, data rides.** `.env` (keys) is gitignored and never committed; `config.json`
  + `data/leads.json` ride along in the user's private repo. **Never print/echo a key value**
  (key *names* are fine).
- **Dry-run needs no keys.** `npm run dry-run` and the UI "taste test" use fixtures + a
  fact-built opener — no Apify call, no Claude call, no send, no cost.
- **A UI button must never send live.** `/api/run` is always dry. Live sending only happens
  via `npm start` (DRY_RUN=false) or the scheduled runner.
- **Plain English.** The reader is a non-technical operator. Explain *why* before *how*.

## Commands

| Command | Does |
|---|---|
| `npm run dry-run` | One pass, prints the emails it *would* send. No keys, no cost. |
| `npm start` | One live pass (respects `DRY_RUN` in `.env`). |
| `npm run app` | The local web app → http://localhost:4317 |
| `npm run smoke` | Live wire test — real Apify+Claude+Gmail, sends ONE email to yourself. |
| `npm run typecheck` | `tsc --noEmit`. |

## 24/7 runner

`.github/workflows/cold-brew.yml` runs `npm start` on a cron (default 13:00 UTC Mon–Fri),
commits `data/leads.json` back. Needs 4 repo secrets (the same 4 keys) + Actions enabled.
The "pour window" times shown in the UI are display-only — the real schedule is this cron.

## Safety when testing

- Back up before testing saves: `cp .env .env.bak; cp config.json config.json.bak`. Restore after.
- The live smoke test surfaces REAL lead emails — blur them in any published screenshot/video.
- Publishing the template repo is **approval-gated** (Lilly's call).
