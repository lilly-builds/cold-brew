# Pages & UX Flow — Outreach Autopilot
*The functional design spec. Source of truth for the design thread + the build. Status: LOCKED for v1. Last updated 2026-06-18.*

## Product, in one line
An AI tool for non-technical solo founders that **finds leads and emails them in your voice, 24/7** — set up once, runs itself.

## Design aesthetic (from Lilly's inspo)
**Neo-brutalist + retro-pastel.** Thick black outlines on every card, **hard offset drop-shadows (no blur)**, pastel palette (butter yellow · bubblegum pink · mint green · coral on a cream background), chunky bold display headers, black pill buttons, playful retro-desktop window framing. Friendly and simple — *not* corporate SaaS.

## Design principles
1. **One function per screen** — each does exactly one thing with one obvious primary button.
2. **Phone walkthrough** — onboarding is one full screen at a time (mobile-style), with a small progress indicator.
3. **File drops everywhere** — never make them type what they could hand over. Every context screen takes a dropped file (brand deck, "about" doc, old email, customer list) or a pasted link.
4. **Just-in-time connections** — ask for each key the moment it's needed, never all upfront.
5. **Collect → reveal** — gather their stuff first (low friction), then connecting the AI is the *magic reveal* that digests it.
6. **Always confirm, never blind-trust** — AI-extracted fields are shown for review/edit, never auto-committed.

---

## Onboarding (one screen each)
| # | Screen | The one job |
|---|--------|-------------|
| 0 | **Welcome** | What it does + ~10 min, no coding → [Let's go] |
| 1 | **Drop your stuff** | Paste website + drop brand files (deck/about/sample email). No key yet. |
| 2 | **Connect AI brain** (Anthropic) | The "on switch." On connect, it digests step 1 → ✨ the reveal. |
| 3 | **Your voice** | Editable box showing the AI-extracted brand voice/prompt → edit/approve. |
| 4 | **Who to reach** (ICP) | Pre-filled from their site; can drop a customer list; edit. Configures lead search. |
| 5 | **Connect Gmail + Apify** | Two cards, just-in-time. Gmail = app password; Apify = lead finding. |
| 6 | **Preview** | 3 sample emails in their voice → [Nailed it ✓] / [Tweak]. The wow. |
| 7 | **Test run** | "What WOULD send today" — nothing actually sent. |
| 8 | **Go live** | Send window · daily cap · warm-up toggle → [Turn it on]. |

## The app (3 tabs)
| Tab | The one job |
|-----|-------------|
| 🏠 **Home** (Dashboard + Pipeline merged) | Top: today's sends/opens/replies + warm-up bar + simple funnel. Below: leads table with status + tags. "What's happening + every lead." |
| 📖 **Guide** *(borrow OG `sop-viewer.html`)* | Readable tips: how it works, why warm-up matters, what gets replies (from `strategy-brain.md`). Teach + build trust. |
| ⚙️ **Settings** | Editable rows: Brand & voice, **Email voice & prompt**, Who to reach (ICP), Schedule & caps, Connections (3), Unsubscribe footer. |

**Borrowed from the OG repo:** `analytics.html` → the Home stats/funnel; `sop-viewer.html` → the Guide. (Skip `workflow-visualizer.html` — internal-ops only.)

**Dropped for v1:** a Replies page — replies just land in their real Gmail. (Reply detection + a Replies view = phase 2.)

## The flow
```
0 Welcome → 1 Drop stuff → 2 Connect AI (✨reveal) → 3 Your voice → 4 Who to reach
   → 5 Connect Gmail+Apify → 6 Preview → 7 Test → 8 GO LIVE
                                                       │ lands on
                          ┌──────────── 🏠 Home ───────┘
                          │       ↕              ↕
                       📖 Guide            ⚙️ Settings
```

## How dropped data gets processed (architecture)
- **Default:** processed in-product via the user's connected **Anthropic key.** Claude natively reads PDFs, images, and text, so a dropped file → Claude → structured JSON (voice, offer, ICP) → auto-fills the form. Website links: we fetch page text and feed it in.
- **Fallback lane:** "No key yet? Paste this prompt into your own ChatGPT/Claude and paste the answer back." (Also a nice teaching beat for the tutorial video.)
- The user always reviews/edits the extracted fields before continuing.

## Data layer (locked)
Flat files in the user's **private** repo (`leads.json`, `config.json`), read/written by the GitHub Actions runner. No database for v1. *Secrets hide* (gitignored + Actions Secrets); *data rides* (committed to the private repo).

---

## Claude design prompt (to generate the mockup)
*Attach both inspo JPEGs, then paste:*

> You're a senior product designer. Build an **interactive, clickable HTML prototype** (single self-contained file, Tailwind fine) for a web app called **Outreach Autopilot** — an AI tool for non-technical solo founders that finds leads and emails them in the founder's own voice, 24/7.
>
> **Format: a phone walkthrough — one full screen at a time**, mobile-sized, with a small progress indicator and one obvious primary button per screen. Make the nav actually click forward/back.
>
> **Visual style — match the two attached images:** neo-brutalist + retro-pastel. Thick black outlines on every card, **hard offset drop-shadows with no blur**, pastel palette (butter yellow, bubblegum pink, mint green, coral, on a cream background), chunky bold display headers, black pill buttons, playful retro-desktop framing. Warm, plain-English copy — no jargon.
>
> **One function per screen.** Build these, clickable in order:
> Onboarding: 0) Welcome, 1) Drop your stuff (paste website + a file-drop zone), 2) Connect your AI brain (one "Connect" button — this is the magic "on switch"), 3) Your voice (an editable text box showing the AI-drafted brand voice), 4) Who to reach (business type / city / how many per week, with a file-drop for a customer list), 5) Connect Gmail + Apify (two cards, each a "Connect" button), 6) Preview (3 sample emails in their voice, with Nailed it / Tweak), 7) Test run ("what would send, nothing sent yet"), 8) Go live (send window, daily cap, warm-up toggle).
> Then the app (a 3-tab layout): **Home** (top: today's sent/opened/replied stats + a warm-up progress bar + a simple funnel; below: a leads table with status + tags), **Guide** (a readable tips page), **Settings** (editable rows: Brand & voice, Email voice & prompt, Who to reach, Schedule & caps, Connections, Unsubscribe footer).
>
> Put a **file-drop zone** on the context screens (1, 4). Use realistic placeholder data (med-spa / wellness leads).
