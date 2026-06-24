// ─────────────────────────────────────────────────────────────────────
//  Cold Brew — local app server. ☕
//  Serves the UI and (D2) handles the real work: saving your keys for you,
//  writing your settings, and running a brew. Start it with:  npm run app
// ─────────────────────────────────────────────────────────────────────

import express from 'express';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, writeFileSync, existsSync, mkdirSync, chmodSync } from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..'); // repo root
const PUBLIC = join(__dirname, 'public');

const app = express();
app.use(express.json({ limit: '50mb' })); // base64 file uploads ride in JSON
app.use(express.static(PUBLIC));

// --- helpers ---
function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

/** Is a key already saved in .env? (presence only — never returns the value.) */
function envHas(key) {
  const p = join(ROOT, '.env');
  if (!existsSync(p)) return false;
  return new RegExp(`^\\s*${key}\\s*=.+`, 'm').test(readFileSync(p, 'utf8'));
}

/** The only keys the Connect screens are allowed to save. */
const ALLOWED_KEYS = new Set([
  'ANTHROPIC_API_KEY', 'APIFY_API_KEY', 'GMAIL_ADDRESS', 'GMAIL_APP_PASSWORD', 'SMOKE_TO',
]);

/**
 * Save a pasted key into .env FOR the user — upsert each line, keep everything
 * else intact. This is the whole point of the Connect screens: no file digging.
 * Values are written, never logged or returned.
 */
function upsertEnv(updates) {
  const p = join(ROOT, '.env');
  const existing = existsSync(p) ? readFileSync(p, 'utf8') : '';
  const lines = existing.length ? existing.replace(/\n+$/, '').split('\n') : [];
  for (const [key, val] of Object.entries(updates)) {
    const line = `${key}=${val}`;
    const idx = lines.findIndex((l) => new RegExp(`^\\s*${key}\\s*=`).test(l));
    if (idx >= 0) lines[idx] = line;
    else lines.push(line);
  }
  // .env holds your API keys + Gmail app password — write it owner-read/write only
  // (0600), not the default world-readable 0644. `mode` applies on create; the chmod
  // also tightens an existing file. (chmod is a no-op on Windows — hence the catch.)
  writeFileSync(p, lines.join('\n') + '\n', { encoding: 'utf8', mode: 0o600 });
  try { chmodSync(p, 0o600); } catch { /* non-POSIX filesystem — best effort */ }
}

// --- read API: the UI asks "what's my real state?" ---
app.get('/api/state', (_req, res) => {
  res.json({
    config: readJson(join(ROOT, 'config.json'), null),
    leads: readJson(join(ROOT, 'data', 'leads.json'), []),
    connected: {
      anthropic: envHas('ANTHROPIC_API_KEY'),
      apify: envHas('APIFY_API_KEY'),
      gmail: envHas('GMAIL_APP_PASSWORD'),
    },
  });
});

// --- /api/connect → store a pasted key into .env (effortless secret saving) ---
app.post('/api/connect', (req, res) => {
  try {
    const updates = (req.body && req.body.updates) || {};
    const keys = Object.keys(updates);
    if (!keys.length) return res.status(400).json({ error: 'Nothing to save.' });

    const unknown = keys.filter((k) => !ALLOWED_KEYS.has(k));
    if (unknown.length) return res.status(400).json({ error: `Can't save: ${unknown.join(', ')}` });

    const clean = {};
    for (const k of keys) {
      let v = String(updates[k] ?? '').trim();
      if (!v) return res.status(400).json({ error: `${k} is empty — paste the value first.` });
      if (/[\n\r]/.test(v)) return res.status(400).json({ error: `That looks like more than one line — paste just the ${k} value.` });
      if (k === 'GMAIL_APP_PASSWORD') v = v.replace(/\s+/g, ''); // Google shows it in 4-char groups
      clean[k] = v;
    }

    upsertEnv(clean);

    // The 24/7 runner's GitHub Secrets get set at publish time (Phase E "go live"
    // wizard), once the repo is actually on GitHub. Saving to .env is what makes
    // the local app work right now — no file digging.
    return res.json({
      ok: true,
      saved: Object.keys(clean),
      connected: {
        anthropic: envHas('ANTHROPIC_API_KEY'),
        apify: envHas('APIFY_API_KEY'),
        gmail: envHas('GMAIL_APP_PASSWORD'),
      },
      githubSecrets: 'deferred',
    });
  } catch (e) {
    return res.status(500).json({ error: 'Could not save your key. ' + ((e && e.message) || '') });
  }
});

// --- /api/upload → save the brand/CSV files the user drops in onboarding ---
app.post('/api/upload', (req, res) => {
  try {
    const files = (req.body && req.body.files) || [];
    if (!files.length) return res.status(400).json({ error: 'No files to upload.' });
    const dir = join(ROOT, 'data', 'uploads');
    mkdirSync(dir, { recursive: true });
    const saved = [];
    for (const f of files) {
      // sanitize the name — no path traversal, keep it readable
      const name = String(f.name || '').replace(/[\/\\]/g, '_').replace(/[^\w.\- ]+/g, '_').trim().slice(0, 140);
      if (!name) continue;
      const buf = Buffer.from(String(f.dataBase64 || ''), 'base64');
      if (buf.length > 25 * 1024 * 1024) return res.status(400).json({ error: `${name} is over 25MB.` });
      writeFileSync(join(dir, name), buf);
      saved.push(name);
    }
    return res.json({ ok: true, saved });
  } catch (e) {
    return res.status(500).json({ error: 'Upload failed. ' + ((e && e.message) || '') });
  }
});

// --- /api/config → save the user's settings into config.json ---

/** The only top-level config keys the UI is allowed to write. */
const ALLOWED_CONFIG_KEYS = new Set([
  'sender', 'customer', 'voice', 'find', 'sending', 'default_segment', 'segments', 'paused',
]);

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Deep-merge a partial patch into the existing config. Plain objects merge
 * (so patching just `voice.description` keeps `words_we_use`); arrays and
 * primitives replace wholesale. This is what lets the Settings screens save
 * one field without wiping the rest of config.json.
 */
function deepMerge(base, patch) {
  if (!isPlainObject(base) || !isPlainObject(patch)) return patch;
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    out[k] = isPlainObject(v) && isPlainObject(out[k]) ? deepMerge(out[k], v) : v;
  }
  return out;
}

app.post('/api/config', (req, res) => {
  try {
    const updates = (req.body && req.body.updates) || {};
    if (!isPlainObject(updates)) return res.status(400).json({ error: 'Expected an object of updates.' });
    const keys = Object.keys(updates);
    if (!keys.length) return res.status(400).json({ error: 'Nothing to save.' });

    const unknown = keys.filter((k) => !ALLOWED_CONFIG_KEYS.has(k));
    if (unknown.length) return res.status(400).json({ error: `Can't save unknown setting(s): ${unknown.join(', ')}` });

    const current = readJson(join(ROOT, 'config.json'), null);
    if (!current) return res.status(500).json({ error: 'config.json is missing or unreadable.' });

    const merged = deepMerge(current, updates);

    // Cheap guardrail: never write a config that's lost its spine. The runner
    // validates fully (zod) on its next run; this just stops obvious corruption.
    for (const req of ['sender', 'customer', 'voice', 'find', 'sending', 'segments']) {
      if (merged[req] == null) return res.status(400).json({ error: `Refusing to save — that would drop "${req}".` });
    }

    writeFileSync(join(ROOT, 'config.json'), JSON.stringify(merged, null, 2) + '\n', 'utf8');
    return res.json({ ok: true, saved: keys, paused: !!merged.paused });
  } catch (e) {
    return res.status(500).json({ error: 'Could not save your settings. ' + ((e && e.message) || '') });
  }
});

// --- /api/run → a dry-run TASTE TEST (preview only — never a live send) ---
app.post('/api/run', (_req, res) => {
  // Always dry. We spawn the real pipeline (FIND→WRITE) in dry-run via tsx so
  // the previews come from the exact same code a live brew uses — no keys needed.
  const bin = join(ROOT, 'node_modules', '.bin', 'tsx');
  const child = spawn(bin, ['src/preview.ts', '--dry-run'], {
    cwd: ROOT,
    env: { ...process.env, DRY_RUN: 'true' },
  });

  let out = '';
  let err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  child.on('error', (e) => res.status(500).json({ error: 'Could not start the taste test. ' + e.message }));
  child.on('close', (code) => {
    if (code !== 0) return res.status(500).json({ error: 'Taste test failed. ' + (err.trim() || `exit ${code}`) });
    try {
      return res.json(JSON.parse(out.trim()));
    } catch {
      return res.status(500).json({ error: 'Taste test returned something unexpected.' });
    }
  });
});

const PORT = Number(process.env.PORT) || 4317;
// Bind to loopback only — this is a personal local tool that reads your settings
// and writes your keys. It should never be reachable from the wider network.
const server = app.listen(PORT, '127.0.0.1', () => {
  console.log(`\n☕ Cold Brew is brewing → http://localhost:${PORT}\n   (Ctrl-C to stop)\n`);
});
server.on('error', (e) => {
  if (e && e.code === 'EADDRINUSE') {
    console.error(
      `\n✗ Port ${PORT} is already in use — Cold Brew is probably already open in another tab/terminal.` +
        `\n   Close it, or start on another port:  PORT=4318 npm run app\n`,
    );
  } else {
    console.error('\n✗ Could not start Cold Brew:', (e && e.message) || e, '\n');
  }
  process.exit(1);
});
