# Outreach Autopilot — Build Plan
*Working name. Status: **PLAN COMPLETE → BUILD.** Last updated 2026-06-18.*
*Companion docs in this repo: `pages-and-flow.md` (UX spec + design prompt) · `strategy-brain.md` (effectiveness research + principles bank) · `the-system/` (persona-spine, segment-generator, the-method) · `examples/`.*

## One line
**Set up your personalized outbound once — an AI finds leads and emails them in your voice, 24/7, follows up, and tracks replies — without you in the loop and without renting a SaaS.** For non-technical solo founders / small-team operators.

---

## 1. Problem + moat
- **Problem:** operators who need steady, personalized outbound but can't sustain the grind (research → send → follow up day 3/7 → don't double-touch → track) and aren't technical enough to automate it.
- **Moat vs Claude's email connector:** the connector is a chat assistant you drive one session at a time. This is an **autonomous system** — holds the lead list + statuses, runs on a schedule, follows up, applies the brand voice identically every time, *while you don't.* "The connector writes an email; this runs your outbound function."
- **Honest scope:** value shows up at **volume + recurrence + own-it-not-rent-it.** 30 leads once → just use the connector.

## 2. The experience (fun + easy)
**Collect → reveal.** They drop their stuff first (low friction), then connecting the AI is the *magic reveal* that digests it into their voice + plan. **File drops everywhere; just-in-time connections; one function per screen; phone-walkthrough.** Full screen-by-screen spec in **`pages-and-flow.md`**.

## 3. Architecture — SETTLED for v1
| Decision | Locked choice | Notes |
|---|---|---|
| **Medium** | **Cold email** | RVM/voice dropped entirely (ElevenLabs + Drop Cowboy cut). |
| **Send method** | **App Password + SMTP** from the user's own Gmail/Workspace | NOT OAuth in v1 — OAuth drags in per-user Cloud-project setup + 7-day token death. App password = ~4 clicks, validated live. OAuth (`gmail.send` only) = phase-2 hedge. |
| **Warm-up ramp** | **Core feature** | Start ~10/day, ramp gradually to cap, auto-throttle on bounces/complaints. Keeps them out of spam jail. |
| **Lead finding** | **Apify** — Google Maps scraper (find businesses by ICP) **+ dedicated email-extractor actor** (get emails reliably) | Pluggable, not glued to Apify. Outputs JSON → merges into `leads.json`. |
| **The brain** | lean base prompt (principles as guardrails) + user's brand layer (auto-extracted from their site/files) + per-lead cheap call for the opener | See `the-system/` + `strategy-brain.md`. |
| **Personalization** | **20/80** — one specific true opener (cheap Haiku call) + templated body per segment | Validated by research. Hard rule: **specific-or-skip** (generic < none); bulletproof fallbacks; 50–100 words. |
| **Connections (BYOK)** | **Anthropic + Gmail (app password) + Apify** | "Bring Your Own Keys" — user pays usage directly (pennies/lead). |
| **24/7 runner** | **GitHub Actions cron** on the user's **private** instance repo | Free, no extra host, owned. Commit-back doubles as keep-alive. |
| **Data layer** | **Flat files in the private repo** (`leads.json`, `config.json`) | No DB for v1. "Secrets hide, data rides." Tagging = a field on each record. |
| **Setup** | local wizard + Claude interview + **Claude-in-Chrome guided key flows** (handle has-account + needs-account) | Collect→reveal; processing of dropped files via the user's Anthropic key (Claude reads PDF/image/text natively); copy-paste-into-your-own-AI = fallback lane. User never edits `.env`. |
| **Compliance** | unsubscribe link + physical address + **honest personalization (never fabricate)** | CAN-SPAM + on-brand honesty as a feature. |

## 4. UX (locked — spec in `pages-and-flow.md`)
- **Aesthetic:** neo-brutalist + retro-pastel (thick black outlines, hard offset shadows, butter-yellow/pink/mint/coral on cream, chunky type, pill buttons).
- **Onboarding (one screen each):** 0 Welcome → 1 Drop your stuff → 2 Connect AI (✨reveal) → 3 Your voice (editable prompt) → 4 Who to reach (ICP) → 5 Connect Gmail+Apify → 6 Preview (3 samples) → 7 Test run → 8 Go live.
- **App (3 tabs):** 🏠 Home (Dashboard+Pipeline merged) · 📖 Guide (borrow OG `sop-viewer.html`) · ⚙️ Settings (incl. editable email voice/prompt).
- **Dropped for v1:** Replies page (replies land in their Gmail). Reply detection = phase 2.

## 5. Scope
**v1 (this build):** Apify finds leads + emails → personalize (20% opener) → send from their mailbox w/ warm-up → follow-ups + state → 24/7 GitHub Actions → guided setup (collect→reveal, Chrome key flows) → phone-walkthrough UI → Home/Guide/Settings.
**Phase 2:** audience-archetype from socials, dedicated-domain/SES scaling, OAuth (`gmail.send`) hedge, live hosted dashboard + managed DB, Replies page + reply detection, A/B subject lines, RVM/SMS mediums.

## 6. Repos & assets
- **Public template repo:** the clone-and-run template — built in `~/Desktop/outreach-engine/` (not yet git-initialized / published).
- **Each user's instance:** their own **private** repo, made from the template ("Use this template").
- **Vault (backup):** `lilly-builds/opterra-sales` (PRIVATE) — the original full Opterra system, renamed + privatized. Local working copy: `~/Desktop/OPTERRA/opterra-rev-ops/lead-gen-optiflow/`.
- **Built so far:** `the-system/` (persona-spine, segment-generator, the-method), `examples/med-spa-worked-example.md`, `strategy-brain.md`, `pages-and-flow.md`, `PLAN.md`. (README + CLAUDE.md will be rewritten for the running-system product during build.)

## 7. Cost model
**BYOK** — user pays Apify (~$0.01–0.05/lead) + Anthropic (~pennies/lead) directly; runner is free (GitHub Actions). vs. $97–297/mo flat SaaS. That's the "cheaper + you own it" wedge.

## 8. Execution order (mirrors task board #11–#17)
1. **Pipeline core** — Apify find+email → Claude personalize (20% opener on templated body) → SMTP send (app password) → write `leads.json`. **Dry-run mode first** (print what it would send).
2. **Follow-ups + scheduling** — day-3/7 touches, dedup, status, unsubscribe.
3. **24/7 runner** — GitHub Actions cron + secrets (`gh secret set`), commit-back state.
4. **Setup wizard** — collect→reveal interview + Claude-in-Chrome key flows (Anthropic, Gmail app-password, Apify), file-drop processing via their key, writes config/secrets.
5. **UI** — wire the phone-walkthrough design (from Lilly's design thread) → Home / Guide / Settings.
6. **Onboarding polish + publish** — README, sample data, test-mode preview, 3-sample wow; sanitize; publish public template repo under `lilly-builds`.

## 9. ▶️ POST-COMPACTION — START HERE
We just finished **planning**; next phase is **BUILD**. To resume:
1. Read this `PLAN.md` + `pages-and-flow.md` + `strategy-brain.md` (all in `~/Desktop/outreach-engine/`).
2. Start at **Execution step 1 — Pipeline core, dry-run first.** Reuse the gutted logic from the vault (`~/Desktop/OPTERRA/opterra-rev-ops/lead-gen-optiflow/src/`) but strip to: Apify → Claude opener → SMTP. No ElevenLabs/Drop Cowboy/Supabase/HITL.
3. Build/sanitize locally; **publish only on Lilly's approval.** The UI design is being generated separately in Lilly's "Claude design" thread.

## Open (cosmetic only)
- **Name** — working title "Outreach Autopilot." TBD.
