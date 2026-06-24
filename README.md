# ☕ Cold Brew

> **Clone-and-run AI that finds your leads and emails them in your voice, 24/7.**
> It finds real businesses, writes each one a personal cold email in *your* voice, and sends
> it from *your own* inbox — slow-steeped so you never land in spam. No SaaS, no monthly fee,
> your keys, your data.

Most cold email is generic, and generic gets ignored. Cold Brew writes outreach that sounds
like *you* and speaks to the specific person on the other end — built on the persona +
per-audience pattern real sales teams use, with an honesty rule baked in: it leads with
something genuinely true about their business, and never makes facts up.

---

## How it works

```
FIND  →  WRITE  →  SEND  →  (repeat, 24/7)
```

1. **Find** — [Apify](https://apify.com) discovers real businesses that match your ideal
   customer (Google Maps), plus their email where it can get one.
2. **Write** — Claude writes the *one* personalized opening line per lead (the 20%); the rest
   of the email is your own pre-written, on-brand template (the 80%). One cheap call per lead.
3. **Send** — it goes out from your own Gmail over an app password — your address, your
   reputation. Plain text, like a human typed it.
4. **Repeat** — a free GitHub Actions cron runs it every morning and remembers who you've
   reached, so you wake up to a fresh batch — and you just reply to the warm ones.

It **slow-steeps**: a warm-up ramp starts small and builds gently so inbox providers learn to
trust a brand-new sender, instead of flagging a day-one blast as spam.

---

## ▶️ Quick start

```bash
git clone <your-fork>  &&  cd outreach-engine
npm install
npm run dry-run        # prints the emails it WOULD send — no keys, no cost
npm run app            # the setup app → http://localhost:4317
```

`npm run dry-run` works the moment you clone — it uses sample businesses, calls nothing, and
sends nothing, so you can see real drafted emails for free. Then open the app and it walks you
through pasting your keys, tuning your voice, and going live — no JSON, no terminal.

### What you'll need (the app helps you get each one)

| Key | For | Where |
|---|---|---|
| `ANTHROPIC_API_KEY` | writing the openers | console.anthropic.com |
| `APIFY_API_KEY` | finding the leads | console.apify.com |
| `GMAIL_ADDRESS` + `GMAIL_APP_PASSWORD` | sending | a Gmail [app password](https://myaccount.google.com/apppasswords) |

Keys live in `.env` (gitignored, never committed). Your business lives in `config.json` (ships
as the Brightleaf demo — replace it with yours). Your **lead list** (`data/leads.json`) is
gitignored too — it fills with real prospects' email addresses as you run, so it stays on your
machine and never gets pushed. The *shape* of a lead is documented in `data/leads.example.json`.
**Secrets hide, data rides — but other people's contact data stays home.**

---

## The setup app

`npm run app` → **http://localhost:4317** (a local app, bound to your machine only):

- **Onboarding** — paste your keys, drop your brand docs, tune *your blend* (voice), pick who
  to reach, and run a **taste test** (a safe dry-run preview — nothing sends).
- **Home / The Pot** — every business you've brewed and how warm it's gotten.
- **Settings** — Your Blend (voice), The Barista (opener length + guidance), The Beans (who to
  find + daily cap), The Steep (warm-up + the master on/off switch), The Machine (your keys),
  the unsubscribe footer.

---

## Commands

| Command | Does |
|---|---|
| `npm run dry-run` | One pass, prints what it *would* send. No keys, no cost. |
| `npm run app` | The local setup app at http://localhost:4317 |
| `npm run smoke` | Live wire test — real Apify + Claude + Gmail, sends ONE email **to yourself**. |
| `npm start` | One live pass (set `DRY_RUN=false` in `.env` first). |

## Going 24/7

Fork into a **private** GitHub repo, add your 4 keys as Actions secrets, enable Actions. The
included workflow (`.github/workflows/cold-brew.yml`) runs your brew on a schedule and persists
your updated lead list back — free on the GitHub Actions free tier. (Because `data/leads.json`
is gitignored to keep real prospect emails out of any public copy, the workflow *force-adds* it
so state still persists in your private fork. Keep that fork private — it holds real emails.)

---

## A note on doing this honestly

Cold Brew is deliberately built to be **honest**. It's instructed to *never fabricate facts*
about a person and to lead with something genuinely true about their business. Personalized is
not the same as fake. Use it to reach people you can actually help — that's also what makes
cold outreach work. Every email carries a real mailing address and an easy opt-out
(CAN-SPAM basics).

**Honoring opt-outs.** When someone replies "STOP" (or just asks off), add their email — or their
whole domain — to `data/suppressed.json` (copy `data/suppressed.example.json` to start). The
engine never writes to or sends to anyone on that list again, and marks them *opted out*.

---

*Distilled from a real, shipped AI outreach pipeline. Fork it, fill in your business, make it yours.*

> The underlying prompt system (the persona spine + per-audience generator it's built on) lives
> in [`the-system/`](the-system/) and [`START-HERE.md`](START-HERE.md) if you want to run the
> writing pattern by hand in any AI chat.
