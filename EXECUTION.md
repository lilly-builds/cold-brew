# Outreach Autopilot — Execution Plan

*Architecture is settled (see `PLAN.md`). This is the **order we build in**, so we move
steady from plan → built without rework. Last updated 2026-06-18.*

**The rule that sets the order:** lock the things that everything else sits on *first*
(the data shape + the voice prompt), prove the engine is real *early* (one live test),
finish the autonomous guts, then put the pretty face on last — because the face (Settings,
onboarding) is mostly an editor for the data shape, so the data shape has to be final first.

---

## Where we are right now (updated 2026-06-18)
- ✅ **Phase A — Foundation:** config-driven brand voice (`config.json` `voice` block) +
  email-finding Apify actor (`lukaskrivka/google-maps-with-contact-details`) locked.
- ✅ **Phase B — Prove it's real:** all three live wires (Apify, Claude, Gmail) confirmed
  via `npm run smoke` — real find, real opener, real send to inbox.
- ✅ **Phase C — Engine (lean):** 24/7 runner built (`.github/workflows/cold-brew.yml`).
  Follow-ups deferred to Phase 2.
- ✅ **Phase D1 — Cold Brew UI:** the design rebuilt as a no-build local app (`npm run app`
  → `localhost:4317`), pixel-perfect, verified in-browser.
  - **DESIGN DECISION (locked): keep the framed 1280×872 card look.** A full-screen variant
    was tried in-browser and rejected — the framed design stays. Files were never changed.
- ✅ **Phase D2a — the Connect screens (DONE 2026-06-18):** paste-a-key fields in onboarding
  steps 2 & 5 + Settings → The Machine → `POST /api/connect` saves each key into `.env` FOR
  the user (no file digging); per-provider **Claude-in-Chrome** guided prompts; a **"Don't have
  Claude in Chrome?"** reveal with the *confirmed* install flow (Add-to-Chrome Web Store link +
  `claude --chrome` — verified against code.claude.com/docs, not guessed). App boots reading
  real connected state from `/api/state`. Verified live end-to-end (type → save → auto-advance).
- ✅ **Phase D2b — mobile design integrated (DONE 2026-06-18):** responsive at a 760px
  breakpoint — below it, a single-column phone layout renders (`mobileView` + helpers in
  `app.js`): title bar, progress-bar onboarding shell with sticky CTA, the Connect paste UI,
  trimmed Home (stat row + cup meter + lead-card list), icon-only bottom 3-tab nav, full-screen
  settings subpages. The locked desktop 1280×872 frame is untouched above the breakpoint.
  Verified in-browser (onboarding, Connect, Home, nav, Settings all render).
- ✅ **Onboarding file uploads made real (DONE 2026-06-18):** drop zones now open a real file
  picker (click) *and* accept drag-drop → `POST /api/upload` saves to `data/uploads/`
  (gitignored). Verified end-to-end in-browser.
- ✅ **Phase D2c — UI ↔ engine wired + agent-tested (DONE 2026-06-19):** Settings/onboarding
  write `config.json`; Home/The Pot read real `leads.json` (with empty states); Taste-test /
  Dry-run call `POST /api/run` (real dry-run preview); the master switch writes `paused` and the
  runner early-exits on it. **Full agent browser test passed, desktop + mobile** (PASS/FAIL log
  at the bottom of this file). The face now actually drives the engine.
- ⏭️ **NEXT: Phase E** — #17 polish/docs (rewrite README/CLAUDE.md — still say "prompts-only")
  + #14 sanitize & publish under `lilly-builds`. **Publish only on Lilly's approval.**

---

## Phase A — Lock the foundation ✅ DONE
*Small, boring, and the reason nothing downstream gets rebuilt.*
1. ✅ Voice/brand drives the prompt from config (not a hardcoded copy).
2. ✅ Swap to the email-finding Apify actor.
- **Done when:** `config.json` holds everything the AI needs about *you*, and the email
  actor is set. ✔

## Phase B — Prove it's real ✅ DONE
3. ✅ **Live-wire smoke test** (`npm run smoke`): real Apify find, real Claude opener, real
   send to Lilly's inbox — all three wires confirmed (2026-06-18).

## Phase C — The engine (LEAN: runner only) ✅ DONE
*Scope decision 2026-06-18: v1 = the runner. Follow-ups + reply-detection travel together as
the first Phase-2 upgrade ("don't build the nudge until it can hear the reply"). Dedup,
status, and the unsubscribe line are already built.*
4. ✅ **24/7 runner** — GitHub Actions cron (`.github/workflows/cold-brew.yml`) runs `npm
   start` on a schedule, commits `leads.json` back (state + keep-alive). Free on a private
   repo (~150 of 2,000 free min/month). *(task #16)*
- **Done when (locally):** ✔ built + validated. Goes live once the repo's on GitHub with
  secrets set — handled in Phase D's wizard.

## Phase D — The face (Cold Brew UI)
**D1 ✅ DONE** — the design is rebuilt as a no-build local web app (`npm run app` →
`localhost:4317`): full 9-step onboarding + app (Home / The Pot / Guide / Settings + 6
subpages + pause modal), pixel-perfect, verified in-browser. Files: `app/server.js` (Express)
+ `app/public/{index.html,styles.css,app.js}` (vanilla, design verbatim). Mock data for now.

**D2 — wire it to the real engine:**
6. ✅ **The Connect screens (steps 2 & 5 + Settings → The Machine) — DONE.** Each is a real
   screen that:
   - **invites them to paste the key** → POST `/api/connect` → the server upserts it into `.env`
     for them. They never touch a file. (GitHub Secrets for the runner happen at publish time.)
   - gives a **copy-paste Claude-in-Chrome prompt** they run in Claude Code — Claude walks them
     to the provider dashboard and hands back the key.
   - has a **"Don't have Claude in Chrome?"** reveal → Add-to-Chrome (Web Store) + `claude --chrome`
     (confirmed exact, not guessed). App reads real connected state from `/api/state` on boot.
7. **Integrate the mobile design (responsive)** — single-column onboarding, bottom 3-tab nav,
   trimmed Home (stats + cup meter + lead list), full-screen settings subpages. *(task #20)*
8. **Wire config + data** — Settings/onboarding write `config.json`; Home/The Pot read real
   `leads.json`; "Taste test"/"Dry run" call `/api/run` (dry-run preview); the master switch
   pauses the runner. *(task #19)*
- **Why the UI came after the engine:** the Settings/onboarding screens are editors for
  `config.json` — lock the data shape + prove the engine first, build the screen once.
- **Done when:** you set the whole thing up from the UI — paste keys, tune your blend, go
  live — no JSON, no terminal.

---

## Phase D2c (#19) — wire UI ↔ engine  ✅ DONE 2026-06-19 (as-built + test log)

**What shipped (matches the spec below):**
- **Backend (`app/server.js`):** `POST /api/config` (whitelist top-level keys + deep-merge a
  partial patch into `config.json`, never drops the spine) and `POST /api/run` (spawns the real
  pipeline in dry-run via `node_modules/.bin/tsx src/preview.ts --dry-run`, returns drafted
  previews as JSON — **never a live send**). New file `src/preview.ts` runs FIND→WRITE dry and
  prints clean JSON. `paused` added to the `Config` type + zod schema; `src/run.ts` early-exits
  when `config.paused`.
- **Frontend (`app/public/app.js`):** `boot()` seeds every field from `/api/state` (Blend ←
  `voice.description`, Beans ← `find.apify.input`, footer ← `sender.unsubscribe_line`, cap ←
  `sending.daily_cap`, company ← `sender.company`, pause ← `!paused`). Save buttons (Your Blend,
  The Beans, footer) read live inputs → `POST /api/config`; onboarding steps 3 & 4 save on
  advance; cap steppers + master switch persist live. Home/The Pot render real `leads.json`
  (status→cup map: sent=POURED · found/personalized=STEEPING · skipped/failed=SPILLED) with
  empty states. Taste test / Dry run (steps 6 & 7 + both empty states) call `runDry()` →
  `/api/run`. Both desktop `view()` and `mobileView()` wired. `render()` no longer clobbers
  config-seeded values (only restores non-empty typed text). **Bonus fix:** onboarding steps 2 & 5
  now show a CTA when the key is *already* connected (was a dead-end on re-open).

### Agent browser test — PASS/FAIL (2026-06-19, localhost:4317, real keys present)
- ✅ Boot seeds all fields from real config (blend, biztype `med spa`, city `Scottsdale, AZ`, cap 10, company `Brightleaf`, connected ×3).
- ✅ Onboarding step-3 save: edited Blend → persisted to `config.voice.description`, advanced.
- ✅ Onboarding step-4 save: biztype+city → `find.apify.input` (`maxCrawled`/`warmup` preserved by deep-merge).
- ✅ Taste test (steps 6/7): `runDry()` → `/api/run` → 2 real previews rendered (Lumen Aesthetics, Glow Bar MedSpa).
- ✅ Finish "Start the brew" → Home, `paused:false` persisted.
- ✅ Home/Pot **empty state** ("Nothing brewed yet ☕" + taste-test) with 0 leads.
- ✅ Home/Pot **populated**: 3 real leads mapped right — 2 POURED (`sent ✓`), 1 SPILLED (`no email found`); filter chips show real counts (All·3/Poured·2/Steeping·0/Spilled·1); Poured filter works.
- ✅ Settings saves (footer, beans) persist + deep-merge (signature/address/maxCrawled preserved) + return to grid.
- ✅ Master switch: pause → `config.paused:true`; resume → `false`. Runner early-exits when paused, reaches FIND when not.
- ✅ Mobile (forced `innerWidth=420`): Home renders real leads + 3-tab nav; mobile Settings "Save changes" wired to the real `saveBlend` handler (real click → persisted).
- ✅ `tsc --noEmit` clean; `node --check` clean on both JS files.
- ⚠️ **Known-cosmetic (not wired, by design — no config field exists):** The Barista page (cup-size + instructions), the pour-window times, the warm-up on/off toggle, and the Home "Slow steep DAY 6/21" card are display-only. Email length / barista instructions / schedule times aren't in the `Config` shape (schedule lives in the GitHub Actions cron). Flagged for a later pass if we want them editable.

---

### Original spec (kept for reference)

*Goal: the screens stop being a pretty mock and actually drive the engine. Build ALL of it,
then have an agent browser-test the whole app, THEN bring it to Lilly for review.*

**Backend (in `app/server.js`):**
1. **`POST /api/config`** — accept a partial config patch `{ updates: {...} }`, validate, deep-merge
   into `config.json`, write it back. (Mirror `upsertEnv`'s safety: only allow known top-level keys
   — `sender`, `customer`, `voice`, `find`, `sending`, `segments`, `unsubscribe`, `paused`.) Read the
   exact shape from `config.json` + `src/types.ts` (the `Config` type) — DON'T invent keys.
2. **`POST /api/run`** — run a **dry-run preview only** (never a live send from a UI button in v1).
   Import/spawn the pipeline in `DRY_RUN` mode, return `{ leads: [...drafted previews] }` (business,
   city, subject, opener). Used by step 6 "Taste test", step 7 "Dry run", and a Home "Taste test".
3. `/api/state` already returns `{ config, leads, connected }` — use it on the read side.

**Frontend (in `app/public/app.js`) — both desktop `view()` and `mobileView()`:**
4. **Seed inputs from real config on boot.** Extend `App.boot()` to also pull `config` from
   `/api/state` and hydrate state (Your Blend ← `voice.description`, Beans ← `find`/`customer`,
   Steep ← `sending`, footer ← `unsubscribe`, etc.). Today the fields are static `value="..."`.
5. **Save on click.** Each Settings subpage's "Save changes" (and step 8 "Start the brew") reads the
   live input values (use the `getElementById` + `data-keep` pattern the Connect fields already use —
   render() wipes the DOM, so read BEFORE setState) → `POST /api/config`. Replace the `backToSettings`
   no-op handlers on the Save buttons with real save handlers.
6. **Home / The Pot read real leads.** Render the hero stats, funnel, and lead table/list from
   `state.leads` (loaded via `/api/state`), not the hardcoded `leads`/`funnel` arrays. Add an empty
   state ("nothing brewed yet — run a taste test") when `leads` is empty (true for a fresh user).
7. **Taste test / Dry run call `/api/run`** and render the returned previews (steps 6 & 7).
8. **Master switch** (The Steep → "Take the pot off the heat") → `POST /api/config { paused: true }`.
   The runner (`src/run.ts` / the workflow) must early-exit when `config.paused` is true — wire that too.

**Then — agent browser-automation test pass (before Lilly reviews):**
- Restart `npm run app`. Walk the FULL flow in Chrome (desktop AND mobile via forced `innerWidth<760`
  or DevTools device mode — Chrome won't shrink a desktop window below ~500px):
  onboarding 0→8 → save a blend/beans/steep → confirm it persisted to `config.json` → run a dry-run →
  confirm previews render → Home shows real (or empty) leads → toggle pause → confirm `config.paused`
  flips. Log every issue, batch-fix, re-test until clean.
- ⚠️ **Don't clobber real keys/config while testing saves.** Back up first
  (`cp .env .env.real-backup`, `cp config.json config.json.bak`), test, restore. Dry-run needs NO keys.
- Produce a short PASS/FAIL test summary for Lilly's review.

## Phase E — Ship
8. **Sanitize + publish** the public template repo under `lilly-builds` + rewrite
   `README.md` / `CLAUDE.md` (they still say "prompts-only") + sample data + 3-sample
   "wow" preview. *(tasks #14, #17)*
- **Done when:** someone can click "Use this template," run the wizard, and be live.

---

## The dependency picture (why this order)
```
A. data shape + voice  ──┐
                         ├──►  B. prove wires  ──►  C. engine (follow-ups, 24/7)  ──►  D. UI/onboarding  ──►  E. publish
   (everything sits on   │                                                              ▲
    the config shape)    └──────────────────────────────────────────────────────────┘
                            the UI edits the config shape, so the shape must be final first
```

## Your design: the optimal moment is **Phase D**
You have it built — great. We slot it in right after the engine works end-to-end live and the
config shape is frozen. That way it wires up once and doesn't get reworked. *If* you'd rather
see the shell on screen sooner for motivation, we can drop a static version in earlier and
connect it to real data in Phase D — just know the Settings/onboarding screens may shift a bit.
