// Cold Brew — standalone no-build port of the .dc.html design prototype.
// The templating layer (<x-dc>, <sc-if>, <sc-for>, {{ }}, onClick, style-hover/active)
// is replaced by plain JS template literals + delegated listeners.
// The `class Component` logic (state, handlers, renderVals) is ported verbatim.

const App = {
  state: {
    onboarded: false,
    step: 0,
    aiConnected: false,
    gmailConnected: false,
    apifyConnected: false,
    files1: [],
    files4: [],
    uploading1: false, uploading4: false, uploadErr: '',
    view: 'home', settingsPage: null, leadFilter: 'all', dailyCap: 25, warmup: true, sending: true, emailLen: 'short',
    confirmPause: false,
    // ── D2: Connect screens (real keys) ──
    connecting: { anthropic: false, apify: false, gmail: false },
    connErr: { anthropic: '', apify: '', gmail: '' },
    showInstall: false, // "Don't have Claude in Chrome?" reveal
    copied: '',         // which copy button just fired (transient ✓)
    // ── D2c: config (seeded from /api/state) + leads + taste test ──
    cfgLoaded: false,
    cfgBlend: '', cfgBizType: '', cfgCity: '', cfgFooter: '', cfgCompany: '', cfgGuidance: '',
    leadsData: [],                 // real leads.json rows
    runPreviews: null,             // dry-run taste-test results (null = not run yet)
    running: false, runErr: '',    // taste test in-flight / error
    saving: '', saveErr: '',       // settings save in-flight / error
  },

  setState(patchOrFn, cb) {
    const patch = typeof patchOrFn === 'function' ? patchOrFn(this.state) : patchOrFn;
    this.state = Object.assign({}, this.state, patch);
    render();
    if (cb) cb();
  },

  // ── onboarding nav ──
  next() { this.setState(s => ({ step: Math.min(8, s.step + 1) })); },
  obBack() { this.setState(s => ({ step: Math.max(0, s.step - 1) })); },
  // Remember that setup is done so a reload lands on the dashboard, not step 0.
  _rememberOnboarded(done) { try { if (done) localStorage.setItem('cb_onboarded', '1'); else localStorage.removeItem('cb_onboarded'); } catch (_) {} },
  obSkip() { this._rememberOnboarded(true); this.setState({ onboarded: true, view: 'home' }); },
  finish() { this._rememberOnboarded(true); this._persistPaused(false); this.setState({ onboarded: true, view: 'home', sending: true }); },
  obPrimary() {
    // Read + persist the current step's fields BEFORE we re-render (render wipes the DOM).
    const step = this.state.step;
    if (step === 3) { const v = this._val('cb-blend'); if (v) this._saveConfig({ voice: { description: v } }).then(() => this.setState({ cfgBlend: v })).catch(() => {}); }
    if (step === 4) {
      const bt = this._val('cb-biztype'); const city = this._val('cb-city');
      const input = {}; if (bt) input.searchStringsArray = [bt]; if (city) input.locationQuery = city;
      if (Object.keys(input).length) this._saveConfig({ find: { apify: { input } }, sending: { daily_cap: this.state.dailyCap } }).then(() => this.setState({ cfgBizType: bt, cfgCity: city })).catch(() => {});
    }
    if (step === 8) this.finish(); else this.next();
  },
  // ── real file upload (onboarding drop zones) ──
  pickFiles(which) { const el = document.getElementById('cb-file-' + which); if (el) el.click(); },
  _uploadFiles(which, fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const key = which === '1' ? 'files1' : 'files4';
    const busy = which === '1' ? 'uploading1' : 'uploading4';
    this.setState({ [busy]: true, uploadErr: '' });
    Promise.all(files.map(f => new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve({ name: f.name, dataBase64: String(r.result).split(',')[1] || '' });
      r.onerror = () => resolve(null);
      r.readAsDataURL(f);
    }))).then((payload) => {
      const good = payload.filter(Boolean);
      return fetch('/api/upload', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: good }),
      }).then(async (resp) => {
        const data = await resp.json().catch(() => ({}));
        // Don't show files as "attached" if the server rejected them (too big, write error).
        if (!resp.ok || !data || data.ok === false) throw new Error((data && data.error) || 'Upload failed — the file may be too big, or the app stopped.');
        const names = data.saved || good.map(g => g.name);
        this.setState(s => ({ [key]: [...s[key], ...names], [busy]: false, uploadErr: '' }));
      });
    }).catch((e) => { this.setState({ [busy]: false, uploadErr: (e && e.message) || 'Upload failed.' }); });
  },

  connectAI() {
    this.setState({ aiConnected: true }, () => {
      setTimeout(() => { if (this.state.step === 2 && !this.state.onboarded) this.next(); }, 1600);
    });
  },
  afterConnect(patch) {
    this.setState(patch, () => {
      if (this.state.gmailConnected && this.state.apifyConnected) {
        setTimeout(() => { if (this.state.step === 5 && !this.state.onboarded) this.next(); }, 1600);
      }
    });
  },
  connectGmail() { this.afterConnect({ gmailConnected: true }); },
  connectApify() { this.afterConnect({ apifyConnected: true }); },

  // ── D2: real key saving (paste → /api/connect → .env) ──
  _val(id) { const el = document.getElementById(id); return el ? el.value.trim() : ''; },
  _busy(which, on) { this.setState(s => ({ connecting: { ...s.connecting, [which]: on } })); },
  _err(which, msg) { this.setState(s => ({ connErr: { ...s.connErr, [which]: msg } })); },
  _save(updates) {
    return fetch('/api/connect', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updates }),
    }).then(async (r) => {
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok) throw new Error(data.error || 'Could not save — is the app still running?');
      return data;
    });
  },
  saveAnthropic() {
    const v = this._val('cb-key-anthropic');
    if (!v) return this._err('anthropic', 'Paste your key first.');
    this._err('anthropic', ''); this._busy('anthropic', true);
    this._save({ ANTHROPIC_API_KEY: v })
      .then(() => { this._busy('anthropic', false); this.connectAI(); })
      .catch((e) => { this._busy('anthropic', false); this._err('anthropic', e.message); });
  },
  saveApify() {
    const v = this._val('cb-key-apify');
    if (!v) return this._err('apify', 'Paste your token first.');
    this._err('apify', ''); this._busy('apify', true);
    this._save({ APIFY_API_KEY: v })
      .then(() => { this._busy('apify', false); this.connectApify(); })
      .catch((e) => { this._busy('apify', false); this._err('apify', e.message); });
  },
  saveGmail() {
    const addr = this._val('cb-gmail-address');
    const pass = this._val('cb-gmail-pass');
    if (!addr || !pass) return this._err('gmail', 'Add your Gmail address and app password.');
    this._err('gmail', ''); this._busy('gmail', true);
    this._save({ GMAIL_ADDRESS: addr, GMAIL_APP_PASSWORD: pass })
      .then(() => { this._busy('gmail', false); this.connectGmail(); })
      .catch((e) => { this._busy('gmail', false); this._err('gmail', e.message); });
  },
  toggleInstall() { this.setState(s => ({ showInstall: !s.showInstall })); },
  copyPrompt(which) { this._copy(CC_PROMPTS[which] || '', which); },
  copyCmd() { this._copy(CLAUDE_CHROME.enableCmd, 'cmd'); },
  _copy(text, tag) {
    if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
    this.setState({ copied: tag });
    setTimeout(() => { if (this.state.copied === tag) this.setState({ copied: '' }); }, 1400);
  },

  // Ask the server for the real state on open: which keys are saved (→ show
  // connected), the saved settings (→ seed every field), and the real leads.
  boot() {
    fetch('/api/state').then(r => r.json()).then((d) => {
      const c = (d && d.connected) || {};
      const cfg = d && d.config;
      const patch = {
        aiConnected: !!c.anthropic, apifyConnected: !!c.apify, gmailConnected: !!c.gmail,
        leadsData: Array.isArray(d && d.leads) ? d.leads : [],
      };
      if (cfg) {
        const input = (cfg.find && cfg.find.apify && cfg.find.apify.input) || {};
        patch.cfgLoaded = true;
        patch.cfgBlend = (cfg.voice && cfg.voice.description) || '';
        patch.cfgGuidance = (cfg.voice && cfg.voice.guidance) || '';
        patch.emailLen = (cfg.voice && cfg.voice.opener_length) || this.state.emailLen;
        patch.cfgBizType = Array.isArray(input.searchStringsArray) ? input.searchStringsArray.join(', ') : '';
        patch.cfgCity = input.locationQuery || '';
        patch.cfgFooter = (cfg.sender && cfg.sender.unsubscribe_line) || '';
        patch.cfgCompany = (cfg.sender && cfg.sender.company) || '';
        patch.dailyCap = (cfg.sending && cfg.sending.daily_cap) || this.state.dailyCap;
        patch.warmup = !(cfg.sending && cfg.sending.warmup_enabled === false);
        patch.sending = !cfg.paused;
      }
      // Already set up? Skip the wizard. Either we saved the "done" flag, or all
      // three keys are connected (so they've clearly been through setup before).
      let flag = false; try { flag = localStorage.getItem('cb_onboarded') === '1'; } catch (_) {}
      if (flag || (c.anthropic && c.apify && c.gmail)) patch.onboarded = true;
      this.setState(patch);
    }).catch(() => {});
  },

  // ── D2c: write settings back to config.json ──
  _saveConfig(updates) {
    return fetch('/api/config', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updates }),
    }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.error || 'Could not save — is the app still running?');
      return d;
    });
  },
  saveBlend() {
    const v = this._val('cb-blend');
    this.setState({ saving: 'brand', saveErr: '' });
    this._saveConfig({ voice: { description: v } })
      .then(() => this.setState({ saving: '', cfgBlend: v, settingsPage: null }))
      .catch((e) => this.setState({ saving: '', saveErr: e.message }));
  },
  saveBeans() {
    const cap = this.state.dailyCap;
    const bt = this._val('cb-biztype');
    const city = this._val('cb-city');
    const input = { maxCrawledPlacesPerSearch: cap };
    if (bt) input.searchStringsArray = [bt];
    if (city) input.locationQuery = city;
    this.setState({ saving: 'who', saveErr: '' });
    this._saveConfig({ find: { max_leads_per_run: cap, apify: { input } }, sending: { daily_cap: cap } })
      .then(() => this.setState({ saving: '', cfgBizType: bt, cfgCity: city, settingsPage: null }))
      .catch((e) => this.setState({ saving: '', saveErr: e.message }));
  },
  saveFooter() {
    const v = this._val('cb-footer');
    this.setState({ saving: 'footer', saveErr: '' });
    this._saveConfig({ sender: { unsubscribe_line: v } })
      .then(() => this.setState({ saving: '', cfgFooter: v, settingsPage: null }))
      .catch((e) => this.setState({ saving: '', saveErr: e.message }));
  },
  // The Barista: opener length + your extra guidance both feed the live AI prompt.
  saveBarista() {
    const guidance = this._val('cb-barista');
    const len = this.state.emailLen;
    this.setState({ saving: 'barista', saveErr: '' });
    this._saveConfig({ voice: { opener_length: len, guidance } })
      .then(() => this.setState({ saving: '', cfgGuidance: guidance, settingsPage: null }))
      .catch((e) => this.setState({ saving: '', saveErr: e.message }));
  },
  // Steppers persist the daily cap live (no Save button on The Steep). Bump the
  // find volume to match so the finder actually fetches enough beans to fill the cap.
  _persistCap() {
    const cap = this.state.dailyCap;
    this._saveConfig({ sending: { daily_cap: cap }, find: { max_leads_per_run: cap, apify: { input: { maxCrawledPlacesPerSearch: cap } } } }).catch(() => {});
  },
  _persistPaused(paused) { this._saveConfig({ paused }).catch(() => {}); },

  // ── D2c: dry-run TASTE TEST (preview only — never sends) ──
  runDry() {
    this.setState({ running: true, runErr: '' });
    fetch('/api/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Taste test failed.'); return d; })
      .then((d) => this.setState({ running: false, runPreviews: Array.isArray(d.leads) ? d.leads : [] }))
      .catch((e) => this.setState({ running: false, runErr: e.message }));
  },

  // Re-watch the tour. Keep the real connected/config state — just rewind to step 0.
  replay() { this._rememberOnboarded(false); this.setState({ onboarded: false, step: 0, showInstall: false }); },

  // ── app nav ──
  goHome() { this.setState({ view: 'home' }); },
  goLeads() { this.setState({ view: 'leads' }); },
  goGuide() { this.setState({ view: 'guide' }); },
  goSettings() { this.setState({ view: 'settings', settingsPage: null }); },
  backToSettings() { this.setState({ settingsPage: null }); },
  openSetting(key) { this.setState({ view: 'settings', settingsPage: key }); },
  back() {
    const s = this.state;
    if (s.view === 'settings' && s.settingsPage) { this.setState({ settingsPage: null }); return; }
    this.setState({ view: 'home' });
  },
  setFilter(key) { this.setState({ leadFilter: key }); },
  setLen(key) { this.setState({ emailLen: key }); },
  capUp() { this.setState(s => ({ dailyCap: Math.min(100, s.dailyCap + 5) }), () => this._persistCap()); },
  capDown() { this.setState(s => ({ dailyCap: Math.max(5, s.dailyCap - 5) }), () => this._persistCap()); },
  toggleWarmup() { const on = !this.state.warmup; this.setState({ warmup: on }); this._saveConfig({ sending: { warmup_enabled: on } }).catch(() => {}); },
  togglePause() { const nowSending = !this.state.sending; this.setState({ sending: nowSending }); this._persistPaused(!nowSending); },
  askPause() { this.setState({ confirmPause: true }); },
  cancelPause() { this.setState({ confirmPause: false }); },
  confirmPauseDo() { this.setState({ sending: false, confirmPause: false }); this._persistPaused(true); },

  renderVals() {
    const s = this.state;
    const v = s.view;
    const sc = s.step;
    const onboarding = !s.onboarded;

    // onboarding derived
    const pipColors = ['#8B5E3C', '#FFFDF5'];
    const obPips = Array.from({ length: 9 }, (_, i) => ({ color: i <= sc ? '#8B5E3C' : '#FFFDF5' }));
    const scenes = ['Press start ☕', 'Pick your blend', 'Wake the barista', 'Taste your blend', 'Hunt fresh beans', 'Plug in the machine', 'Taste test', 'Dry run', 'Start the brew!'];
    const glyphs = ['☕', '🫘', '⚡', '✍', '🔍', '🔌', '😋', '🧪', '🚀'];
    const ctaLabels = ['Let’s brew →', 'Next →', 'Next →', 'Sounds like me →', 'Find my beans →', 'Next →', 'These are perfect →', 'Looks right →', 'Start the brew ☕'];
    // Steps 2 & 5 normally hide the CTA and auto-advance when you connect. But if
    // the keys are ALREADY connected (re-opening the app), show the CTA so you're
    // never stuck with no way forward.
    const obShowCTA = !((sc === 2 && !s.aiConnected) || (sc === 5 && !(s.gmailConnected && s.apifyConnected)));

    const emails = [
      { to: 'Radiant Med Spa · Austin', subject: 'Quick idea for your spring bookings', body: "Saw your new red-light room — that's exactly the kind of thing people search for and can't find. I help spas like yours get found by locals who are ready to book. Worth a quick look?" },
      { to: 'Glow Wellness Co · Austin', subject: 'Loved the cryo setup', body: "Your cryo + IV combo is genuinely rare in Austin. I help studios turn that into steady weekday bookings without you touching ads. Open to me sending one example?" },
      { to: 'Serenity Skin Bar · Austin', subject: 'Keeping the Tuesday chairs full', body: "Weekday gaps are the quiet killer for skin bars. I've got a simple way to keep them booked that runs itself. Mind if I show you what it'd look like for Serenity?" },
    ];
    const testRuns = [
      { name: 'Pure Aesthetics', city: 'Austin, TX', subject: 'A small idea for your new injectables menu' },
      { name: 'Bloom Beauty Lounge', city: 'Round Rock, TX', subject: 'Filling your slow Mondays' },
      { name: 'Lumen Med Spa', city: 'Cedar Park, TX', subject: 'Loved your before/afters' },
    ];

    const connections = [
      { name: 'Apify', sub: 'Grinds fresh beans (leads)', icon: '◎', color: '#A6E3C1' },
      { name: 'Anthropic', sub: 'The barista — writes your blend', icon: '⚡', color: '#CBA6E9' },
      { name: 'Gmail', sub: 'Pours from your inbox', icon: '✉', color: '#F6AFD4' },
    ];

    // ── Real leads (from leads.json via /api/state) → display rows ──
    const leads = (s.leadsData || []).map(leadRow);
    const hasLeads = leads.length > 0;
    const cnt = { poured: 0, steeping: 0, spilled: 0 };
    leads.forEach(l => {
      if (l.status === 'POURED') cnt.poured++;
      else if (l.status === 'STEEPING') cnt.steeping++;
      else cnt.spilled++;
    });
    const total = leads.length;
    // Real "steep day" = how many distinct days we've actually sent on, +1 for today.
    const sentDates = new Set((s.leadsData || []).filter(l => l.status === 'sent' && l.sent_at).map(l => String(l.sent_at).slice(0, 10)));
    const steepDay = sentDates.size + 1;
    const pctOf = (n) => (total ? Math.round((n / total) * 100) : 0) + '%';
    const funnel = [
      { label: 'Beans found', value: total, pct: '100%' },
      { label: 'Poured', value: cnt.poured, pct: pctOf(cnt.poured) },
      { label: 'Steeping', value: cnt.steeping, pct: pctOf(cnt.steeping) },
      { label: 'Spilled', value: cnt.spilled, pct: pctOf(cnt.spilled) },
    ];

    const fmap = { all: null, poured: 'POURED', steeping: 'STEEPING', spilled: 'SPILLED' };
    const want = fmap[s.leadFilter];
    const filteredLeads = want ? leads.filter(l => l.status === want) : leads;
    const filterChips = [
      { key: 'all', label: `All · ${total}` },
      { key: 'poured', label: `Poured · ${cnt.poured}` },
      { key: 'steeping', label: `Steeping · ${cnt.steeping}` },
      { key: 'spilled', label: `Spilled · ${cnt.spilled}` },
    ].map(c => ({ key: c.key, label: c.label, active: s.leadFilter === c.key, notActive: s.leadFilter !== c.key }));

    const lenOptions = ['Short', 'Medium', 'Long'].map(l => {
      const k = l.toLowerCase();
      return { key: k, label: l, active: s.emailLen === k, notActive: s.emailLen !== k };
    });

    const clip = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
    const nConn = [s.aiConnected, s.apifyConnected, s.gmailConnected].filter(Boolean).length;
    const settings = [
      { key: 'brand', label: 'Your Blend', value: clip(s.cfgBlend, 42) || 'How you sound', icon: '🫖', color: '#FBE08C' },
      { key: 'email', label: 'The Barista', value: `${s.emailLen[0].toUpperCase()}${s.emailLen.slice(1)} opener${s.cfgGuidance ? ' · your guidance' : ' · specific, one ask'}`, icon: '⚡', color: '#F6AFD4' },
      { key: 'who', label: 'The Beans', value: clip([s.cfgBizType, s.cfgCity].filter(Boolean).join(' · '), 34) || 'Who to reach', icon: '🫘', color: '#A6E3C1' },
      { key: 'schedule', label: 'The Steep', value: `${s.dailyCap}/day · ${s.sending ? 'steeping ☕' : 'off the heat'}`, icon: '☕', color: '#FF9D7E' },
      { key: 'connections', label: 'The Machine', value: `${nConn}/3 connected`, icon: '🔌', color: '#CBA6E9' },
      { key: 'footer', label: 'Unsubscribe footer', value: clip(s.cfgFooter, 38) || 'Auto-added to every cup', icon: '✉', color: '#A9D4F5' },
    ].map(r => ({ ...r }));

    const mobile = (typeof window !== 'undefined') && window.innerWidth < 760;

    return {
      mobile,
      progressPct: `${Math.round(((sc + 1) / 9) * 100)}%`,
      onboarding, app: s.onboarded,
      // onboarding
      obLevel: sc + 1, obStepNum: sc + 1, obPips,
      obScene: scenes[sc], obGlyph: glyphs[sc],
      obCanBack: sc > 0, obFirst: sc === 0,
      obShowCTA, obPrimaryLabel: ctaLabels[sc] || 'Next →',
      obS0: sc === 0, obS1: sc === 1, obS2: sc === 2, obS3: sc === 3, obS4: sc === 4, obS5: sc === 5, obS6: sc === 6, obS7: sc === 7, obS8: sc === 8,
      obAINot: !s.aiConnected, obAIYes: s.aiConnected,
      obGmailNot: !s.gmailConnected, obGmailYes: s.gmailConnected,
      obApifyNot: !s.apifyConnected, obApifyYes: s.apifyConnected,
      obBothConnected: s.gmailConnected && s.apifyConnected,
      // D2 connect state
      connErr: s.connErr, connecting: s.connecting, showInstall: s.showInstall, copied: s.copied,
      connAnthropic: s.aiConnected, connApify: s.apifyConnected, connGmail: s.gmailConnected,
      obFiles1: s.files1, obFiles4: s.files4,
      obUploading1: s.uploading1, obUploading4: s.uploading4, uploadErr: s.uploadErr,
      emails, testRuns,
      // app
      vHome: v === 'home', vLeads: v === 'leads', vGuide: v === 'guide', vSettings: v === 'settings',
      notHome: v !== 'home', notLeads: v !== 'leads', notGuide: v !== 'guide', notSettings: v !== 'settings',
      settingsGrid: v === 'settings' && !s.settingsPage,
      pBrand: v === 'settings' && s.settingsPage === 'brand',
      pEmail: v === 'settings' && s.settingsPage === 'email',
      pWho: v === 'settings' && s.settingsPage === 'who',
      pSchedule: v === 'settings' && s.settingsPage === 'schedule',
      pConnections: v === 'settings' && s.settingsPage === 'connections',
      pFooter: v === 'settings' && s.settingsPage === 'footer',
      connections, funnel, leads, filteredLeads, filterChips, lenOptions, settings,
      // real leads + counts (Home/Pot)
      hasLeads, leadCount: total, statPoured: cnt.poured, statSteeping: cnt.steeping, statSpilled: cnt.spilled,
      companyName: s.cfgCompany || 'Your brand',
      // config-bound field values (seeded from /api/state on boot)
      cfgBlend: s.cfgBlend, cfgBizType: s.cfgBizType, cfgCity: s.cfgCity, cfgFooter: s.cfgFooter, cfgGuidance: s.cfgGuidance,
      // taste test + save status
      running: s.running, runErr: s.runErr, runPreviews: s.runPreviews, saveErr: s.saveErr,
      dailyCap: s.dailyCap,
      warmupTrack: s.warmup ? '#A6E3C1' : '#fff',
      warmupKnob: s.warmup ? '27px' : '1px',
      warmupOn: s.warmup, steepDay,
      sending: s.sending, paused: !s.sending,
      confirmPause: !!s.confirmPause,
    };
  },
};

// ──────────────────────────────────────────────────────────────────────────
// D2 Connect helpers — paste-a-key UX + the Claude-in-Chrome guided flow.
// ──────────────────────────────────────────────────────────────────────────

// Copy-paste prompts the user runs in Claude Code; their Claude-in-Chrome then
// walks them to the right dashboard and hands back the key.
const CC_PROMPTS = {
  anthropic: `Use Claude in Chrome to open console.anthropic.com, go to API Keys, create a new key named "Cold Brew", then show me the key so I can copy it.`,
  apify: `Use Claude in Chrome to open console.apify.com, open Settings → Integrations, copy my Personal API token, then show it to me.`,
  gmail: `Use Claude in Chrome to open myaccount.google.com/apppasswords, create an app password named "Cold Brew", then show me the 16-character password.`,
};
// Confirmed from code.claude.com/docs/en/chrome — the extension is a Web Store add,
// the terminal step is `claude --chrome`. (Not guessed.)
const CLAUDE_CHROME = {
  store: 'https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn',
  enableCmd: 'claude --chrome',
};

// A paste-the-key input. data-keep makes the value survive a re-render.
function keyField(id, label, placeholder, type) {
  return `
    <label style="font:700 11px 'Space Mono',monospace;letter-spacing:.5px;color:#141414;display:block;margin-bottom:6px;">${label}</label>
    <input id="${id}" data-keep="${id}" type="${type || 'text'}" placeholder="${placeholder}" autocomplete="off" autocapitalize="off" spellcheck="false" style="width:100%;font:600 14px 'Space Mono',monospace;color:#141414;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:3px 3px 0 #141414;padding:12px 14px;outline:none;box-sizing:border-box;">`;
}

// The "let Claude grab it for you" guided prompt + the toggle for the install reveal.
function chromePrompt(which, x) {
  return `
    <div style="margin-top:14px;border-top:2px dashed #141414;padding-top:13px;">
      <div style="font:800 12px 'Archivo';color:#141414;margin-bottom:6px;">☕ No key yet? Let Claude grab it.</div>
      <div style="font:500 12px/1.4 'Space Grotesk';color:#141414;opacity:.72;margin-bottom:8px;">Paste this into Claude Code — your Claude-in-Chrome opens the right page and hands you the key:</div>
      <div style="background:#141414;color:#FBF3DE;border-radius:9px;padding:11px 12px;font:600 11.5px/1.5 'Space Mono',monospace;white-space:pre-wrap;">${CC_PROMPTS[which]}</div>
      <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-top:9px;">
        <div role="button" data-act="copyPrompt" data-arg="${which}" style="font:800 12px 'Archivo';background:#fff;border:2.5px solid #141414;border-radius:999px;padding:7px 14px;cursor:pointer;box-shadow:2px 2px 0 #141414;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">${x.copied === which ? 'Copied ✓' : 'Copy prompt'}</div>
        <div role="button" data-act="toggleInstall" style="font:700 12px 'Space Grotesk';color:#141414;opacity:.6;cursor:pointer;text-decoration:underline;" data-hover="opacity:1;">Don't have Claude in Chrome?</div>
      </div>
    </div>`;
}

// The honest two-step install reveal (shown once per Connect screen).
function installReveal(x) {
  if (!x.showInstall) return '';
  return `
    <div style="margin-top:4px;background:#FFFDF5;border:3px solid #141414;border-radius:13px;box-shadow:4px 4px 0 #141414;padding:15px 16px;max-width:540px;">
      <div style="font:900 14px 'Archivo';color:#141414;margin-bottom:10px;">Get Claude in Chrome — two steps</div>
      <div style="font:600 12.5px/1.5 'Space Grotesk';color:#141414;margin-bottom:6px;"><b>1.</b> Add the free Claude extension to your browser:</div>
      <a href="${CLAUDE_CHROME.store}" target="_blank" rel="noopener" style="display:inline-block;font:800 12px 'Archivo';background:#A9D4F5;border:2.5px solid #141414;border-radius:999px;padding:8px 15px;color:#141414;text-decoration:none;box-shadow:2px 2px 0 #141414;">＋ Add to Chrome ↗</a>
      <div style="font:600 12.5px/1.5 'Space Grotesk';color:#141414;margin:12px 0 6px;"><b>2.</b> Turn it on in your terminal:</div>
      <div style="display:flex;align-items:center;gap:8px;">
        <code style="flex:1;background:#141414;color:#FBF3DE;border-radius:8px;padding:10px 12px;font:600 13px 'Space Mono',monospace;">${CLAUDE_CHROME.enableCmd}</code>
        <div role="button" data-act="copyCmd" style="font:800 12px 'Archivo';background:#fff;border:2.5px solid #141414;border-radius:8px;padding:9px 13px;cursor:pointer;box-shadow:2px 2px 0 #141414;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">${x.copied === 'cmd' ? '✓' : 'Copy'}</div>
      </div>
      <div style="font:500 11.5px/1.45 'Space Grotesk';color:#141414;opacity:.6;margin-top:10px;">Needs Claude Code + a paid Claude plan (Pro or Max). No access yet? Join the list at claude.ai/chrome.</div>
    </div>`;
}

// A small inline error line under a Connect button. Error text can echo server
// or config strings, so escape it before it touches innerHTML.
function connError(msg) {
  if (!msg) return '';
  return `<div style="margin-top:9px;font:700 12.5px 'Space Grotesk';color:#141414;background:#FF9D7E;border:2.5px solid #141414;border-radius:9px;padding:8px 12px;">⚠ ${esc(msg)}</div>`;
}

// Settings → The Machine: one connection card with live status + inline re-paste.
const MACHINE_META = {
  apify:     { name: 'Apify',              sub: 'Grinds fresh beans (leads)',  color: '#A6E3C1', icon: '◎', save: 'saveApify' },
  anthropic: { name: 'Anthropic · Claude', sub: 'The barista — writes your blend', color: '#CBA6E9', icon: '⚡', save: 'saveAnthropic' },
  gmail:     { name: 'Gmail',              sub: 'Pours from your own inbox',   color: '#F6AFD4', icon: '✉', save: 'saveGmail' },
};
function machineCard(which, x) {
  const m = MACHINE_META[which];
  const connected = which === 'anthropic' ? x.connAnthropic : which === 'apify' ? x.connApify : x.connGmail;
  const busy = x.connecting[which];
  const fields = which === 'gmail'
    ? keyField('cb-gmail-address', 'YOUR GMAIL ADDRESS', 'you@gmail.com', 'text') + `<div style="height:11px;"></div>` + keyField('cb-gmail-pass', 'GMAIL APP PASSWORD', 'abcd efgh ijkl mnop', 'password')
    : keyField(which === 'anthropic' ? 'cb-key-anthropic' : 'cb-key-apify',
        which === 'anthropic' ? 'PASTE YOUR ANTHROPIC API KEY' : 'PASTE YOUR APIFY API TOKEN',
        which === 'anthropic' ? 'sk-ant-...' : 'apify_api_...', 'password');
  return `
    <div style="background:#fff;border:4px solid #141414;border-radius:14px;box-shadow:6px 6px 0 #141414;padding:16px;">
      <div style="display:flex;align-items:center;gap:14px;">
        <span style="width:46px;height:46px;flex:none;background:${m.color};border:3px solid #141414;border-radius:11px;display:flex;align-items:center;justify-content:center;font:900 20px 'Archivo';">${m.icon}</span>
        <div style="flex:1;min-width:0;"><div style="font:800 17px 'Archivo';color:#141414;">${m.name}</div><div style="font:500 13px 'Space Grotesk';opacity:.65;">${m.sub}</div></div>
        ${connected
          ? `<span style="font:800 12px 'Space Mono',monospace;color:#141414;background:#A6E3C1;border:2.5px solid #141414;border-radius:999px;padding:5px 12px;">✓ Connected</span>`
          : `<span style="font:800 12px 'Space Mono',monospace;color:#141414;background:#FF9D7E;border:2.5px solid #141414;border-radius:999px;padding:5px 12px;">Not set</span>`}
      </div>
      <div style="margin-top:14px;">
        ${fields}
        ${which === 'gmail' ? `<div style="font:500 11.5px 'Space Grotesk';color:#141414;opacity:.65;margin-top:6px;">App password (not your login) — needs 2-step verification on.</div>` : ``}
        ${connError(x.connErr[which])}
        <div role="button" data-act="${m.save}" style="display:inline-block;margin-top:12px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:11px 22px;font:800 14px 'Archivo';cursor:${busy ? 'default' : 'pointer'};opacity:${busy ? '.6' : '1'};box-shadow:4px 4px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #FF9D7E;">${busy ? 'Saving…' : (connected ? 'Update key →' : 'Connect →')}</div>
        ${chromePrompt(which, x)}
      </div>
    </div>`;
}

// ──────────────────────────────────────────────────────────────────────────
// D2c helpers — escape, real-lead rows, and the dry-run "taste test" block.
// ──────────────────────────────────────────────────────────────────────────

// Escape user/config text before it goes into HTML (value="" or textarea body).
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// One real lead (leads.json shape) → a display row. The five statuses map onto
// the cup metaphor: POURED (sent) · STEEPING (queued) · SPILLED (skipped/failed).
const LEAD_VIEW = {
  sent:             { status: 'POURED',   color: '#CBA6E9', tag: 'sent ✓' },
  personalized:     { status: 'STEEPING', color: '#fff',    tag: 'ready to pour' },
  found:            { status: 'STEEPING', color: '#fff',    tag: 'queued' },
  skipped_no_email: { status: 'SPILLED',  color: '#FF9D7E', tag: 'no email found' },
  skipped_no_hook:  { status: 'SPILLED',  color: '#FF9D7E', tag: 'nothing specific to say' },
  skipped_suppressed: { status: 'SPILLED', color: '#FF9D7E', tag: 'opted out' },
  failed:           { status: 'SPILLED',  color: '#FF9D7E', tag: 'send failed' },
};
function leadRow(l) {
  const v = LEAD_VIEW[l.status] || { status: 'STEEPING', color: '#fff', tag: l.status || '' };
  const city = [l.city, l.state].filter(Boolean).join(', ') || '—';
  return { name: l.business_name || 'Unknown', city, status: v.status, color: v.color, tag: v.tag };
}

// The shared "Taste test" block — a real dry-run preview. Used in onboarding
// steps 6 & 7 and as the empty state on Home / The Pot. Same handler everywhere.
function previewBlock(x) {
  if (x.running) {
    return `<div style="background:#FBE08C;border:3px solid #141414;border-radius:14px;box-shadow:5px 5px 0 #141414;padding:24px;text-align:center;font:800 16px 'Archivo';color:#141414;">☕ Brewing your taste test… <span style="opacity:.6;font:600 14px 'Space Grotesk';">(reading sample beans, no key needed)</span></div>`;
  }
  if (x.runErr) {
    return `${connError(x.runErr)}<div role="button" data-act="runDry" style="display:inline-block;margin-top:12px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:12px 22px;font:800 14px 'Archivo';cursor:pointer;box-shadow:4px 4px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #FF9D7E;">Try again ↺</div>`;
  }
  if (x.runPreviews && x.runPreviews.length) {
    return `<div style="display:flex;flex-direction:column;gap:14px;">${x.runPreviews.map(e => `
      <div style="background:#fff;border:3px solid #141414;border-radius:14px;box-shadow:5px 5px 0 #141414;overflow:hidden;">
        <div style="background:#CBA6E9;border-bottom:3px solid #141414;padding:9px 14px;font:700 12px 'Space Mono',monospace;color:#141414;">To: ${esc(e.business)}${e.city ? ' · ' + esc(e.city) : ''}</div>
        <div style="padding:15px;">
          <div style="font:800 16px 'Archivo';color:#141414;margin-bottom:7px;">${esc(e.subject)}</div>
          <div style="font:500 14px/1.5 'Space Grotesk';color:#141414;opacity:.85;">${esc(e.opener)}</div>
        </div>
      </div>`).join('')}
      <div role="button" data-act="runDry" style="align-self:flex-start;background:#fff;border:3px solid #141414;border-radius:999px;padding:9px 18px;font:800 13px 'Archivo';color:#141414;cursor:pointer;box-shadow:3px 3px 0 #141414;" data-hover="transform:translate(2px,2px);box-shadow:1px 1px 0 #141414;">↺ Brew another batch</div>
    </div>`;
  }
  if (x.runPreviews && !x.runPreviews.length) {
    return `<div style="background:#fff;border:3px dashed #141414;border-radius:14px;padding:22px;text-align:center;font:600 15px 'Space Grotesk';color:#141414;">No cups drafted — set a business type & city in <b>The Beans</b>, then try again.<br><div role="button" data-act="runDry" style="display:inline-block;margin-top:12px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:10px 20px;font:800 13px 'Archivo';cursor:pointer;">Re-run ↺</div></div>`;
  }
  return `<div role="button" data-act="runDry" style="display:inline-block;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:14px 26px;font:800 16px 'Archivo';cursor:pointer;box-shadow:5px 5px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:3px 3px 0 #FF9D7E;">🧪 Brew a taste test</div>`;
}

// ──────────────────────────────────────────────────────────────────────────
// Markup builder — ports the <x-dc> template. sc-if → conditional, sc-for →
// .map().join(''), {{ expr }} → ${ }, onClick="{{ fn }}" → data-act="fn".
// ──────────────────────────────────────────────────────────────────────────
function view(vals) {
  const x = vals;
  if (x.mobile) return mobileView(x);
  return `
<div style="min-height:100vh;width:100%;background:#FBF3DE;background-image:radial-gradient(#e7d8af 1.6px,transparent 1.6px);background-size:24px 24px;display:flex;align-items:${x.onboarding ? 'center' : 'flex-start'};justify-content:center;padding:32px;">

  <div style="width:min(1280px, 100%);flex:none;${x.onboarding ? 'height:min(872px, calc(100vh - 64px));overflow:hidden;' : 'min-height:872px;overflow:hidden;'}background:#FBF3DE;border:4px solid #141414;border-radius:20px;box-shadow:14px 14px 0 rgba(20,20,20,.18);display:flex;position:relative;">

    <!-- ════════════════ ONBOARDING ════════════════ -->
    ${x.onboarding ? `
      <div style="display:flex;width:100%;height:100%;">

        <!-- ░░ LEFT: coffee-arcade scene ░░ -->
        <div style="width:512px;flex:none;border-right:4px solid #141414;background:linear-gradient(158deg,#F6AFD4 0%,#CBA6E9 48%,#A9D4F5 100%);position:relative;overflow:hidden;display:flex;flex-direction:column;padding:38px;">
          <span style="position:absolute;top:150px;right:60px;font-size:18px;--r:14deg;animation:oaFloat 6s ease-in-out infinite .4s;">✦</span>
          <span style="position:absolute;bottom:200px;left:46px;font-size:20px;--r:8deg;animation:oaFloat 5.5s ease-in-out infinite .8s;">🫘</span>
          <span style="position:absolute;bottom:130px;right:66px;font-size:24px;--r:-10deg;animation:oaFloat 6.5s ease-in-out infinite .2s;">★</span>

          <div style="position:relative;z-index:2;">
            <span style="display:inline-block;font:800 12px 'Space Mono',monospace;letter-spacing:1.5px;color:#141414;background:#FFFDF5;border:3px solid #141414;border-radius:999px;padding:6px 14px;box-shadow:3px 3px 0 #141414;">BREW STEP ${x.obLevel} / 9</span>
            <div style="display:flex;align-items:center;gap:8px;margin-top:16px;">
              <span style="font-size:22px;line-height:1;margin-right:3px;">☕</span>
              ${x.obPips.map(p => `
                <span style="width:15px;height:19px;border:2.5px solid #141414;border-radius:50% 50% 48% 48%;background:${p.color};transform:rotate(18deg);"></span>
              `).join('')}
            </div>
          </div>

          <div style="position:relative;z-index:2;margin:auto 0;display:flex;flex-direction:column;align-items:center;">
            <div style="position:relative;width:300px;background:#FFFDF5;border:4px solid #141414;border-radius:22px;box-shadow:9px 9px 0 #141414;padding:30px 24px 24px;text-align:center;">
              <span style="position:absolute;top:-22px;right:-18px;width:60px;height:60px;background:#FBE08C;border:4px solid #141414;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:28px;box-shadow:3px 3px 0 #141414;animation:oaPop .4s ease both;">${x.obGlyph}</span>
              <div style="animation:oaBob 3.6s ease-in-out infinite;display:flex;justify-content:center;">
                <svg width="150" height="138" viewBox="0 0 150 138" fill="none">
                  <ellipse cx="75" cy="128" rx="40" ry="6" fill="#141414" opacity="0.12"/>
                  <rect x="92" y="4" width="9" height="62" rx="4.5" transform="rotate(12 96 35)" fill="#F6AFD4" stroke="#141414" stroke-width="3"/>
                  <rect x="38" y="34" width="74" height="84" rx="13" fill="#FFFDF5" stroke="#141414" stroke-width="4"/>
                  <path d="M41 74 H109 V104 a10 10 0 0 1 -10 10 H51 a10 10 0 0 1 -10 -10 Z" fill="#8B5E3C"/>
                  <line x1="41" y1="74" x2="109" y2="74" stroke="#141414" stroke-width="3"/>
                  <rect x="52" y="60" width="14" height="14" rx="3" fill="#A9D4F5" stroke="#141414" stroke-width="2.4"/>
                  <rect x="74" y="63" width="12" height="12" rx="3" fill="#CFE6FA" stroke="#141414" stroke-width="2.4"/>
                  <rect x="34" y="29" width="82" height="11" rx="5.5" fill="#FBE08C" stroke="#141414" stroke-width="3.5"/>
                  <circle cx="64" cy="93" r="4.5" fill="#141414"/>
                  <circle cx="86" cy="93" r="4.5" fill="#141414"/>
                  <path d="M66 101 Q75 109 84 101" fill="none" stroke="#141414" stroke-width="3.5" stroke-linecap="round"/>
                  <circle cx="55" cy="100" r="4" fill="#FF9D7E" opacity="0.8"/>
                  <circle cx="95" cy="100" r="4" fill="#FF9D7E" opacity="0.8"/>
                </svg>
              </div>
              <div style="margin-top:10px;font:900 17px 'Archivo';letter-spacing:1px;color:#141414;">COLD&nbsp;BREW</div>
              <div style="font:700 11px 'Space Mono',monospace;color:#141414;opacity:.55;margin-top:2px;">your tiny barista, working 24/7</div>
            </div>
            <div style="margin-top:26px;background:#141414;color:#FFFDF5;border:3px solid #141414;border-radius:999px;padding:9px 20px;font:800 14px 'Archivo';box-shadow:4px 4px 0 rgba(255,255,255,.5);text-align:center;">${x.obScene}</div>
          </div>

          <div style="position:relative;z-index:2;font:700 12px 'Space Mono',monospace;color:#141414;opacity:.55;">≈ 10 min · zero code · pennies a cup</div>
        </div>

        <!-- ░░ RIGHT: step content ░░ -->
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;background:#FFFDF5;">

          <div style="flex:none;padding:24px 40px 0;display:flex;align-items:center;justify-content:space-between;min-height:34px;">
            ${x.obCanBack ? `
              <div role="button" data-act="obBack" style="font:700 12px 'Space Mono',monospace;color:#141414;background:#FBF3DE;border:2.5px solid #141414;border-radius:999px;padding:7px 14px;cursor:pointer;box-shadow:2px 2px 0 #141414;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">← Back</div>
            ` : ``}
            ${x.obFirst ? `<span></span>` : ``}
            <div style="display:flex;align-items:center;gap:14px;">
              <span style="font:700 11px 'Space Mono',monospace;letter-spacing:1px;color:#141414;opacity:.55;">STEP ${x.obStepNum} / 9</span>
              <div role="button" data-act="obSkip" style="font:700 11px 'Space Mono',monospace;color:#141414;opacity:.5;cursor:pointer;" data-hover="opacity:1;">Skip to dashboard →</div>
            </div>
          </div>

          <div class="oa-scroll" style="flex:1;overflow-y:auto;padding:22px 40px 26px;">

            <!-- 0 WELCOME -->
            ${x.obS0 ? `
              <div style="display:flex;flex-direction:column;gap:18px;">
                <div>
                  <span style="font:700 11px 'Space Mono',monospace;letter-spacing:1.5px;text-transform:uppercase;color:#141414;opacity:.6;">An outreach machine you own</span>
                  <h1 style="font:900 44px/.96 'Archivo';letter-spacing:-1.2px;color:#141414;margin:8px 0 0;">Cold leads in.<br>Warm replies out.</h1>
                  <p style="font:500 17px/1.45 'Space Grotesk';color:#141414;opacity:.85;margin:13px 0 0;max-width:490px;">Cold Brew finds your people, writes to them <b>in your voice</b>, and sends from your own inbox — slow-steeped so you never land in spam. Brewing 24/7, for pennies a cup.</p>
                </div>
                <div style="display:flex;flex-direction:column;gap:11px;">
                  <div style="display:flex;align-items:center;gap:13px;background:#A6E3C1;border:3px solid #141414;border-radius:13px;box-shadow:4px 4px 0 #141414;padding:14px 16px;"><span style="font-size:22px;">🫘</span><span style="font:600 16px 'Space Grotesk';color:#141414;">Brew up your brand — drop in your site &amp; docs, we pull <b>your blend</b></span></div>
                  <div style="display:flex;align-items:center;gap:13px;background:#F6AFD4;border:3px solid #141414;border-radius:13px;box-shadow:4px 4px 0 #141414;padding:14px 16px;"><span style="font-size:22px;">⚡</span><span style="font:600 16px 'Space Grotesk';color:#141414;">Blend up the message — the barista crafts each cup in your voice</span></div>
                  <div style="display:flex;align-items:center;gap:13px;background:#FF9D7E;border:3px solid #141414;border-radius:13px;box-shadow:4px 4px 0 #141414;padding:14px 16px;"><span style="font-size:22px;">☕</span><span style="font:600 16px 'Space Grotesk';color:#141414;">Start the brew — warm replies land in your inbox</span></div>
                </div>
              </div>
            ` : ``}

            <!-- 1 DROP YOUR STUFF -->
            ${x.obS1 ? `
              <div style="display:flex;flex-direction:column;gap:17px;max-width:520px;">
                <div>
                  <span style="font:700 11px 'Space Mono',monospace;letter-spacing:1.5px;text-transform:uppercase;color:#141414;opacity:.6;">Pick your blend</span>
                  <h1 style="font:900 34px/1 'Archivo';letter-spacing:-.5px;color:#141414;margin:6px 0 0;">Drop your stuff</h1>
                  <p style="font:500 16px/1.4 'Space Grotesk';color:#141414;opacity:.8;margin:8px 0 0;">Drop in anything that shows who you are — we'll keep it in your project for reference. Your voice comes from what you write in <b>Your Blend</b> next.</p>
                </div>
                <div>
                  <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:6px;">YOUR WEBSITE</label>
                  <input type="text" value="" placeholder="yoursite.com" style="width:100%;font:600 16px 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:4px 4px 0 #141414;padding:13px 15px;outline:none;">
                </div>
                <input type="file" id="cb-file-1" data-upload="1" multiple style="display:none;">
                <div role="button" data-act="pickFiles" data-arg="1" data-drop="1" style="cursor:pointer;background:#fff;border:3px dashed #141414;border-radius:14px;padding:26px 18px;text-align:center;" data-hover="background:#FFF7E0;">
                  <div style="font:900 32px 'Archivo';color:#141414;">⤓</div>
                  <div style="font:800 17px 'Archivo';color:#141414;margin-top:4px;">${x.obUploading1 ? 'Uploading…' : 'Drop files here, or click to pick'}</div>
                  <div style="font:500 13px 'Space Grotesk';color:#141414;opacity:.6;margin-top:3px;">brand deck · about doc · a sample email you'd send</div>
                </div>
                ${x.obFiles1.map(f => `
                  <div style="display:flex;align-items:center;gap:11px;background:#A6E3C1;border:3px solid #141414;border-radius:11px;box-shadow:3px 3px 0 #141414;padding:12px 14px;">
                    <span style="font:900 16px 'Archivo';">✓</span><span style="font:600 15px 'Space Grotesk';color:#141414;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${f}</span><span style="font:700 11px 'Space Mono',monospace;opacity:.5;">attached</span>
                  </div>
                `).join('')}
                ${x.uploadErr ? connError(x.uploadErr) : ``}
              </div>
            ` : ``}

            <!-- 2 CONNECT AI -->
            ${x.obS2 ? `
              <div style="max-width:520px;">
                <span style="font:700 11px 'Space Mono',monospace;letter-spacing:1.5px;text-transform:uppercase;color:#141414;opacity:.6;">Wake the barista</span>
                <h1 style="font:900 34px/1 'Archivo';letter-spacing:-.5px;color:#141414;margin:6px 0 0;">Connect your AI brain</h1>
                <p style="font:500 16px/1.4 'Space Grotesk';color:#141414;opacity:.8;margin:8px 0 18px;">This links your Anthropic account so the barista can write each email in your voice. Don't have a key yet? We'll walk you through getting one.</p>
                ${x.obAINot ? `
                  <div style="background:#CBA6E9;border:3px solid #141414;border-radius:18px;box-shadow:6px 6px 0 #141414;padding:22px;">
                    <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px;">
                      <div style="width:48px;height:48px;flex:none;background:#FFFDF5;border:3px solid #141414;border-radius:11px;display:flex;align-items:center;justify-content:center;font:900 24px 'Archivo';box-shadow:3px 3px 0 #141414;">⚡</div>
                      <div><div style="font:900 17px 'Archivo';color:#141414;">Anthropic · Claude</div><div style="font:600 12px 'Space Mono',monospace;color:#141414;opacity:.6;">The barista's brain</div></div>
                    </div>
                    ${keyField('cb-key-anthropic', 'PASTE YOUR ANTHROPIC API KEY', 'sk-ant-...', 'password')}
                    ${connError(x.connErr.anthropic)}
                    <div role="button" data-act="saveAnthropic" style="display:block;text-align:center;margin-top:12px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:13px;font:800 15px 'Archivo';cursor:${x.connecting.anthropic ? 'default' : 'pointer'};opacity:${x.connecting.anthropic ? '.6' : '1'};box-shadow:4px 4px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #FF9D7E;">${x.connecting.anthropic ? 'Saving…' : 'Save key →'}</div>
                    ${chromePrompt('anthropic', x)}
                  </div>
                  <div style="margin-top:14px;">${installReveal(x)}</div>
                  <p style="font:600 12px 'Space Grotesk';color:#141414;opacity:.55;margin:14px 0 0;">Your key is saved straight into your project — no files to hunt through. It never leaves your machine.</p>
                ` : ``}
                ${x.obAIYes ? `
                  <div style="animation:oaPop .4s ease both;background:#A6E3C1;border:3px solid #141414;border-radius:18px;box-shadow:6px 6px 0 #141414;padding:26px 24px;">
                    <div style="font:900 24px 'Archivo';color:#141414;margin-bottom:14px;">✨ Barista's awake.</div>
                    <div style="display:flex;flex-direction:column;gap:10px;">
                      <div style="display:flex;gap:10px;align-items:center;font:600 15px 'Space Grotesk';color:#141414;"><span>✓</span>Claude is connected</div>
                      <div style="display:flex;gap:10px;align-items:center;font:600 15px 'Space Grotesk';color:#141414;"><span>✓</span>Ready to write in your voice</div>
                      <div style="display:flex;gap:10px;align-items:center;font:600 15px 'Space Grotesk';color:#141414;"><span>✓</span>Nothing sends without your say-so</div>
                    </div>
                  </div>
                  <p style="font:700 14px 'Space Mono',monospace;color:#141414;opacity:.6;margin:14px 0 0;">Pouring the next step…</p>
                ` : ``}
              </div>
            ` : ``}

            <!-- 3 YOUR VOICE / YOUR BLEND -->
            ${x.obS3 ? `
              <div style="max-width:560px;">
                <span style="font:700 11px 'Space Mono',monospace;letter-spacing:1.5px;text-transform:uppercase;color:#141414;opacity:.6;">Taste your blend</span>
                <h1 style="font:900 34px/1 'Archivo';letter-spacing:-.5px;color:#141414;margin:6px 0 0;">Your Blend</h1>
                <p style="font:500 16px/1.4 'Space Grotesk';color:#141414;opacity:.8;margin:8px 0 16px;">Here's the voice your barista pulled from your stuff — every cup it writes will taste like this. Edit anything that doesn't sound like you.</p>
                <textarea id="cb-blend" data-keep="cb-blend" placeholder="How you sound — warm, plain-spoken, no jargon…" style="width:100%;height:240px;resize:none;font:500 15px/1.55 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:12px;box-shadow:5px 5px 0 #141414;padding:15px;outline:none;">${esc(x.cfgBlend)}</textarea>
              </div>
            ` : ``}

            <!-- 4 WHO TO REACH / THE BEANS -->
            ${x.obS4 ? `
              <div style="display:flex;flex-direction:column;gap:15px;max-width:520px;">
                <div>
                  <span style="font:700 11px 'Space Mono',monospace;letter-spacing:1.5px;text-transform:uppercase;color:#141414;opacity:.6;">Where to find the beans</span>
                  <h1 style="font:900 34px/1 'Archivo';letter-spacing:-.5px;color:#141414;margin:6px 0 0;">Who to reach</h1>
                  <p style="font:500 16px/1.4 'Space Grotesk';color:#141414;opacity:.8;margin:8px 0 0;">We guessed your ideal customer from your site. Fix anything that's off.</p>
                </div>
                <div style="display:flex;gap:14px;">
                  <div style="flex:1;"><label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:6px;">BUSINESS TYPE</label><input id="cb-biztype" data-keep="cb-biztype" type="text" value="${esc(x.cfgBizType)}" placeholder="med spa" style="width:100%;font:600 15px 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:4px 4px 0 #141414;padding:12px 14px;outline:none;"></div>
                  <div style="width:170px;flex:none;"><label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:6px;">CITY</label><input id="cb-city" data-keep="cb-city" type="text" value="${esc(x.cfgCity)}" placeholder="Austin, TX" style="width:100%;font:600 15px 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:4px 4px 0 #141414;padding:12px 14px;outline:none;"></div>
                </div>
                <div>
                  <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:6px;">DAILY CAP <span style="opacity:.5;">(emails per day)</span></label>
                  <div style="display:flex;align-items:center;gap:12px;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:4px 4px 0 #141414;padding:8px 12px;max-width:280px;">
                    <div role="button" data-act="capDown" style="width:40px;height:40px;flex:none;background:#FBE08C;border:3px solid #141414;border-radius:8px;font:900 24px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">−</div>
                    <div style="flex:1;text-align:center;font:900 26px 'Archivo';color:#141414;">${x.dailyCap}</div>
                    <div role="button" data-act="capUp" style="width:40px;height:40px;flex:none;background:#A6E3C1;border:3px solid #141414;border-radius:8px;font:900 24px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">+</div>
                  </div>
                </div>
                <input type="file" id="cb-file-4" data-upload="4" accept=".csv,text/csv" multiple style="display:none;">
                <div role="button" data-act="pickFiles" data-arg="4" data-drop="4" style="cursor:pointer;background:#fff;border:3px dashed #141414;border-radius:12px;padding:18px 16px;text-align:center;" data-hover="background:#FFF7E0;">
                  <div style="font:800 15px 'Archivo';color:#141414;">${x.obUploading4 ? 'Uploading…' : '⤓ Already have a customer list?'}</div>
                  <div style="font:500 13px 'Space Grotesk';color:#141414;opacity:.6;margin-top:3px;">Drop a CSV (or click) to keep it in your project — leads are found by the search above</div>
                </div>
                ${x.obFiles4.map(f => `
                  <div style="display:flex;align-items:center;gap:11px;background:#A6E3C1;border:3px solid #141414;border-radius:11px;box-shadow:3px 3px 0 #141414;padding:12px 14px;">
                    <span style="font:900 16px 'Archivo';">✓</span><span style="font:600 15px 'Space Grotesk';color:#141414;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${f}</span><span style="font:700 11px 'Space Mono',monospace;opacity:.5;">attached</span>
                  </div>
                `).join('')}
                ${x.uploadErr ? connError(x.uploadErr) : ``}
              </div>
            ` : ``}

            <!-- 5 GMAIL + APIFY / THE MACHINE -->
            ${x.obS5 ? `
              <div style="display:flex;flex-direction:column;gap:15px;max-width:540px;">
                <div>
                  <span style="font:700 11px 'Space Mono',monospace;letter-spacing:1.5px;text-transform:uppercase;color:#141414;opacity:.6;">Plug in the machine</span>
                  <h1 style="font:900 34px/1 'Archivo';letter-spacing:-.5px;color:#141414;margin:6px 0 0;">Hook up the plumbing</h1>
                  <p style="font:500 16px/1.4 'Space Grotesk';color:#141414;opacity:.8;margin:8px 0 0;">One grinds the beans, one pours the cup. Paste each key — or let Claude grab it for you.</p>
                </div>

                <div style="background:#FBE08C;border:3px solid #141414;border-radius:14px;box-shadow:5px 5px 0 #141414;padding:18px;">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;">
                    <div><div style="font:900 20px 'Archivo';color:#141414;">Apify <span style="font:600 13px 'Space Grotesk';opacity:.6;">· the grinder</span></div><div style="font:500 13px 'Space Grotesk';color:#141414;opacity:.7;">Finds the fresh beans to reach out to</div></div>
                    ${x.obApifyYes ? `<span style="font:900 14px 'Archivo';color:#141414;background:#fff;border:3px solid #141414;border-radius:999px;padding:9px 17px;">✓ Done</span>` : ``}
                  </div>
                  ${x.obApifyNot ? `
                    <div style="margin-top:14px;">
                      ${keyField('cb-key-apify', 'PASTE YOUR APIFY API TOKEN', 'apify_api_...', 'password')}
                      ${connError(x.connErr.apify)}
                      <div role="button" data-act="saveApify" style="display:block;text-align:center;margin-top:12px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:12px;font:800 15px 'Archivo';cursor:${x.connecting.apify ? 'default' : 'pointer'};opacity:${x.connecting.apify ? '.6' : '1'};box-shadow:4px 4px 0 #141414;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #141414;">${x.connecting.apify ? 'Saving…' : 'Save token →'}</div>
                      ${chromePrompt('apify', x)}
                    </div>
                  ` : ``}
                </div>

                <div style="background:#F6AFD4;border:3px solid #141414;border-radius:14px;box-shadow:5px 5px 0 #141414;padding:18px;">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;">
                    <div><div style="font:900 20px 'Archivo';color:#141414;">Gmail <span style="font:600 13px 'Space Grotesk';opacity:.6;">· the pour</span></div><div style="font:500 13px 'Space Grotesk';color:#141414;opacity:.7;">Serves each cup from your own address</div></div>
                    ${x.obGmailYes ? `<span style="font:900 14px 'Archivo';color:#141414;background:#fff;border:3px solid #141414;border-radius:999px;padding:9px 17px;">✓ Done</span>` : ``}
                  </div>
                  ${x.obGmailNot ? `
                    <div style="margin-top:14px;">
                      ${keyField('cb-gmail-address', 'YOUR GMAIL ADDRESS', 'you@gmail.com', 'text')}
                      <div style="height:11px;"></div>
                      ${keyField('cb-gmail-pass', 'GMAIL APP PASSWORD', 'abcd efgh ijkl mnop', 'password')}
                      <div style="font:500 11.5px/1.4 'Space Grotesk';color:#141414;opacity:.65;margin-top:6px;">An <b>app password</b> — not your login. Needs 2-step verification on. Claude can grab it below.</div>
                      ${connError(x.connErr.gmail)}
                      <div role="button" data-act="saveGmail" style="display:block;text-align:center;margin-top:12px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:12px;font:800 15px 'Archivo';cursor:${x.connecting.gmail ? 'default' : 'pointer'};opacity:${x.connecting.gmail ? '.6' : '1'};box-shadow:4px 4px 0 #141414;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #141414;">${x.connecting.gmail ? 'Saving…' : 'Save & connect →'}</div>
                      ${chromePrompt('gmail', x)}
                    </div>
                  ` : ``}
                </div>

                ${installReveal(x)}

                ${x.obBothConnected ? `
                  <div style="animation:oaPop .4s ease both;background:#A6E3C1;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:14px 16px;font:800 15px 'Archivo';color:#141414;">✨ Machine's plugged in — pouring the next step…</div>
                ` : ``}
                <p style="font:600 13px 'Space Grotesk';color:#141414;opacity:.55;margin:0;">Saved right into your project — your keys, your machine, nobody else's.</p>
              </div>
            ` : ``}

            <!-- 6 PREVIEW / TASTE TEST -->
            ${x.obS6 ? `
              <div style="max-width:580px;">
                <span style="font:700 11px 'Space Mono',monospace;letter-spacing:1.5px;text-transform:uppercase;color:#141414;opacity:.6;">Taste test</span>
                <h1 style="font:900 34px/1 'Archivo';letter-spacing:-.5px;color:#141414;margin:6px 0 0;">Does it taste like you?</h1>
                <p style="font:500 16px/1.4 'Space Grotesk';color:#141414;opacity:.8;margin:8px 0 16px;">Brew a few real cups in your blend — a safe preview from sample beans. Nothing sends.</p>
                ${previewBlock(x)}
              </div>
            ` : ``}

            <!-- 7 TEST RUN / DRY RUN -->
            ${x.obS7 ? `
              <div style="max-width:560px;">
                <span style="font:700 11px 'Space Mono',monospace;letter-spacing:1.5px;text-transform:uppercase;color:#141414;opacity:.6;">Dry run — nothing served yet</span>
                <h1 style="font:900 34px/1 'Archivo';letter-spacing:-.5px;color:#141414;margin:6px 0 0;">What would pour today</h1>
                <p style="font:500 16px/1.4 'Space Grotesk';color:#141414;opacity:.8;margin:8px 0 16px;">A peek at today's batch — totally safe, nothing's actually been sent.</p>
                <div style="background:#FBE08C;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:13px 16px;display:flex;align-items:center;gap:11px;margin-bottom:14px;">
                  <span style="font-size:22px;">🧪</span><span style="font:700 14px 'Space Grotesk';color:#141414;">Dry run — drafts only, 0 served, safe to look around</span>
                </div>
                ${previewBlock(x)}
              </div>
            ` : ``}

            <!-- 8 GO LIVE / START THE BREW -->
            ${x.obS8 ? `
              <div style="max-width:540px;">
                <span style="font:700 11px 'Space Mono',monospace;letter-spacing:1.5px;text-transform:uppercase;color:#141414;opacity:.6;">Last step</span>
                <h1 style="font:900 36px/1 'Archivo';letter-spacing:-.5px;color:#141414;margin:6px 0 0;">Set the steep & go</h1>
                <p style="font:500 16px/1.4 'Space Grotesk';color:#141414;opacity:.8;margin:8px 0 16px;">When it pours, how much, and the slow-steep ramp. Change all of it anytime.</p>
                <div style="display:flex;flex-direction:column;gap:14px;">
                  <div style="background:#A6E3C1;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:15px;">
                    <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:8px;">POUR WINDOW <span style="opacity:.55;font-weight:400;">· set by your daily schedule</span></label>
                    <div style="display:flex;align-items:center;gap:10px;">
                      <input type="text" value="9:00 AM" disabled title="Runs on your daily schedule — change it in the workflow cron" style="opacity:.6;cursor:not-allowed;flex:1;font:800 16px 'Archivo';text-align:center;color:#141414;background:#fff;border:3px solid #141414;border-radius:9px;padding:10px;outline:none;">
                      <span style="font:900 18px 'Archivo';">→</span>
                      <input type="text" value="5:00 PM" disabled title="Runs on your daily schedule — change it in the workflow cron" style="opacity:.6;cursor:not-allowed;flex:1;font:800 16px 'Archivo';text-align:center;color:#141414;background:#fff;border:3px solid #141414;border-radius:9px;padding:10px;outline:none;">
                    </div>
                  </div>
                  <div style="background:#FBE08C;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:15px;">
                    <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:8px;">DAILY CAP</label>
                    <div style="display:flex;align-items:center;gap:12px;">
                      <div role="button" data-act="capDown" style="width:40px;height:40px;flex:none;background:#fff;border:3px solid #141414;border-radius:8px;font:900 24px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">−</div>
                      <div style="flex:1;text-align:center;font:900 28px 'Archivo';color:#141414;">${x.dailyCap} <span style="font:600 14px 'Space Grotesk';opacity:.6;">cups / day</span></div>
                      <div role="button" data-act="capUp" style="width:40px;height:40px;flex:none;background:#fff;border:3px solid #141414;border-radius:8px;font:900 24px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">+</div>
                    </div>
                  </div>
                  <div role="button" data-act="toggleWarmup" style="cursor:pointer;background:#F6AFD4;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:15px;display:flex;align-items:center;gap:13px;">
                    <div>
                      <div style="font:900 17px 'Archivo';color:#141414;">Slow steep <span style="font:600 13px 'Space Grotesk';opacity:.65;">(warm-up)</span></div>
                      <div style="font:500 13px/1.35 'Space Grotesk';color:#141414;opacity:.75;">Good cold brew is never rushed. Start small, ramp gently, stay out of spam jail.</div>
                    </div>
                    <div style="margin-left:auto;width:58px;height:32px;flex:none;border:3px solid #141414;border-radius:999px;background:${x.warmupTrack};position:relative;transition:background .2s;">
                      <div style="position:absolute;top:1px;left:${x.warmupKnob};width:24px;height:24px;background:#141414;border-radius:50%;transition:left .2s;"></div>
                    </div>
                  </div>
                </div>
              </div>
            ` : ``}

          </div>

          <!-- onboarding CTA footer -->
          ${x.obShowCTA ? `
            <div style="flex:none;border-top:3px solid #141414;background:#FBF3DE;padding:16px 40px;">
              <div role="button" data-act="obPrimary" style="text-align:center;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:16px;font:800 17px 'Archivo';cursor:pointer;box-shadow:5px 5px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:3px 3px 0 #FF9D7E;" data-active="transform:translate(5px,5px);box-shadow:0 0 0 #FF9D7E;">${x.obPrimaryLabel}</div>
            </div>
          ` : ``}
        </div>
      </div>
    ` : ``}

    <!-- ════════════════ APP ════════════════ -->
    ${x.app ? `
    <div style="display:flex;width:100%;height:100%;">

    <!-- ░░ SIDEBAR ░░ -->
    <div style="width:236px;flex:none;background:#A6E3C1;border-right:4px solid #141414;display:flex;flex-direction:column;padding:22px 18px;">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:30px;">
        <span style="width:44px;height:44px;flex:none;background:#FBE08C;border:3px solid #141414;border-radius:12px;display:flex;align-items:center;justify-content:center;box-shadow:3px 3px 0 #141414;"><svg width="28" height="32" viewBox="0 0 26 32" fill="none"><rect x="13.5" y="1" width="5" height="16" rx="2.5" transform="rotate(13 16 9)" fill="#F6AFD4" stroke="#141414" stroke-width="2"/><path d="M3.5 8 H22.5 L20.4 26.5 a3 3 0 0 1 -3 2.6 H9.1 a3 3 0 0 1 -3 -2.6 Z" fill="#FFFDF5" stroke="#141414" stroke-width="2.4" stroke-linejoin="round"/><path d="M5 15.5 H21 L20.4 26.5 a3 3 0 0 1 -3 2.6 H9.1 a3 3 0 0 1 -3 -2.6 Z" fill="#8B5E3C"/><line x1="4.4" y1="15.5" x2="21.6" y2="15.5" stroke="#141414" stroke-width="2"/></svg></span>
        <span style="font:900 19px/1 'Archivo';letter-spacing:-.3px;color:#141414;">Cold Brew</span>
      </div>

      <div style="display:flex;flex-direction:column;gap:7px;">
        ${x.vHome ? `<div style="display:flex;align-items:center;gap:11px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:11px;padding:11px 13px;font:800 15px 'Archivo';box-shadow:3px 3px 0 #141414;"><span style="display:inline-flex;width:22px;height:22px;flex:none;align-items:center;justify-content:center;"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M12 3 L21 11 H3 Z" fill="#A6E3C1" stroke="#141414" stroke-width="2" stroke-linejoin="round"/><rect x="5.5" y="11" width="13" height="9" rx="1.5" fill="#A6E3C1" stroke="#141414" stroke-width="2"/><rect x="10" y="14.5" width="4" height="5.5" fill="#141414"/></svg></span>Home</div>` : ``}
        ${x.notHome ? `<div role="button" data-act="goHome" style="display:flex;align-items:center;gap:11px;color:#141414;border:3px solid transparent;border-radius:11px;padding:11px 13px;font:700 15px 'Archivo';cursor:pointer;" data-hover="border-color:#141414;background:#FBF3DE;"><span style="display:inline-flex;width:22px;height:22px;flex:none;align-items:center;justify-content:center;"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M12 3 L21 11 H3 Z" fill="#A6E3C1" stroke="#141414" stroke-width="2" stroke-linejoin="round"/><rect x="5.5" y="11" width="13" height="9" rx="1.5" fill="#A6E3C1" stroke="#141414" stroke-width="2"/><rect x="10" y="14.5" width="4" height="5.5" fill="#141414"/></svg></span>Home</div>` : ``}

        ${x.vLeads ? `<div style="display:flex;align-items:center;gap:11px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:11px;padding:11px 13px;font:800 15px 'Archivo';box-shadow:3px 3px 0 #141414;"><span style="display:inline-flex;width:22px;height:22px;flex:none;align-items:center;justify-content:center;"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><rect x="5" y="8" width="14" height="12" rx="2.5" fill="#F6AFD4" stroke="#141414" stroke-width="2"/><path d="M19 11 h2.2 a2 2 0 0 1 2 2 v1 a2 2 0 0 1 -2 2 H19" fill="none" stroke="#141414" stroke-width="2"/><path d="M8 5 q1 -2 4 -2 t4 2" fill="none" stroke="#141414" stroke-width="2" stroke-linecap="round"/><rect x="5" y="8" width="14" height="4" fill="#8B5E3C"/></svg></span>The Pot</div>` : ``}
        ${x.notLeads ? `<div role="button" data-act="goLeads" style="display:flex;align-items:center;gap:11px;color:#141414;border:3px solid transparent;border-radius:11px;padding:11px 13px;font:700 15px 'Archivo';cursor:pointer;" data-hover="border-color:#141414;background:#FBF3DE;"><span style="display:inline-flex;width:22px;height:22px;flex:none;align-items:center;justify-content:center;"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><rect x="5" y="8" width="14" height="12" rx="2.5" fill="#F6AFD4" stroke="#141414" stroke-width="2"/><path d="M19 11 h2.2 a2 2 0 0 1 2 2 v1 a2 2 0 0 1 -2 2 H19" fill="none" stroke="#141414" stroke-width="2"/><path d="M8 5 q1 -2 4 -2 t4 2" fill="none" stroke="#141414" stroke-width="2" stroke-linecap="round"/><rect x="5" y="8" width="14" height="4" fill="#8B5E3C"/></svg></span>The Pot</div>` : ``}

        ${x.vGuide ? `<div style="display:flex;align-items:center;gap:11px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:11px;padding:11px 13px;font:800 15px 'Archivo';box-shadow:3px 3px 0 #141414;"><span style="display:inline-flex;width:22px;height:22px;flex:none;align-items:center;justify-content:center;"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><rect x="4.5" y="4" width="15" height="16" rx="2" fill="#FBE08C" stroke="#141414" stroke-width="2"/><line x1="12" y1="5" x2="12" y2="19" stroke="#141414" stroke-width="2"/><line x1="7" y1="9" x2="10" y2="9" stroke="#141414" stroke-width="1.6"/><line x1="14" y1="9" x2="17" y2="9" stroke="#141414" stroke-width="1.6"/></svg></span>Guide</div>` : ``}
        ${x.notGuide ? `<div role="button" data-act="goGuide" style="display:flex;align-items:center;gap:11px;color:#141414;border:3px solid transparent;border-radius:11px;padding:11px 13px;font:700 15px 'Archivo';cursor:pointer;" data-hover="border-color:#141414;background:#FBF3DE;"><span style="display:inline-flex;width:22px;height:22px;flex:none;align-items:center;justify-content:center;"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><rect x="4.5" y="4" width="15" height="16" rx="2" fill="#FBE08C" stroke="#141414" stroke-width="2"/><line x1="12" y1="5" x2="12" y2="19" stroke="#141414" stroke-width="2"/><line x1="7" y1="9" x2="10" y2="9" stroke="#141414" stroke-width="1.6"/><line x1="14" y1="9" x2="17" y2="9" stroke="#141414" stroke-width="1.6"/></svg></span>Guide</div>` : ``}

        ${x.vSettings ? `<div style="display:flex;align-items:center;gap:11px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:11px;padding:11px 13px;font:800 15px 'Archivo';box-shadow:3px 3px 0 #141414;"><span style="display:inline-flex;width:22px;height:22px;flex:none;align-items:center;justify-content:center;"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><line x1="4" y1="8" x2="20" y2="8" stroke="#141414" stroke-width="2"/><line x1="4" y1="16" x2="20" y2="16" stroke="#141414" stroke-width="2"/><circle cx="9" cy="8" r="3" fill="#CBA6E9" stroke="#141414" stroke-width="2"/><circle cx="15" cy="16" r="3" fill="#CBA6E9" stroke="#141414" stroke-width="2"/></svg></span>Settings</div>` : ``}
        ${x.notSettings ? `<div role="button" data-act="goSettings" style="display:flex;align-items:center;gap:11px;color:#141414;border:3px solid transparent;border-radius:11px;padding:11px 13px;font:700 15px 'Archivo';cursor:pointer;" data-hover="border-color:#141414;background:#FBF3DE;"><span style="display:inline-flex;width:22px;height:22px;flex:none;align-items:center;justify-content:center;"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><line x1="4" y1="8" x2="20" y2="8" stroke="#141414" stroke-width="2"/><line x1="4" y1="16" x2="20" y2="16" stroke="#141414" stroke-width="2"/><circle cx="9" cy="8" r="3" fill="#CBA6E9" stroke="#141414" stroke-width="2"/><circle cx="15" cy="16" r="3" fill="#CBA6E9" stroke="#141414" stroke-width="2"/></svg></span>Settings</div>` : ``}
      </div>

      <div style="margin-top:auto;display:flex;flex-direction:column;gap:10px;">
        ${x.sending ? `
          <div style="background:#FBE08C;border:3px solid #141414;border-radius:12px;box-shadow:3px 3px 0 #141414;padding:12px 13px;">
            <div style="font:700 11px 'Space Mono',monospace;letter-spacing:.5px;color:#141414;opacity:.7;">STATUS</div>
            <div style="display:flex;align-items:center;gap:7px;margin-top:5px;font:900 15px 'Archivo';color:#141414;"><span style="width:11px;height:11px;background:#141414;border-radius:50%;"></span>Steeping ☕</div>
          </div>
        ` : ``}
        ${x.paused ? `
          <div style="background:#FF9D7E;border:3px solid #141414;border-radius:12px;box-shadow:3px 3px 0 #141414;padding:12px 13px;">
            <div style="font:700 11px 'Space Mono',monospace;letter-spacing:.5px;color:#141414;opacity:.7;">STATUS</div>
            <div style="display:flex;align-items:center;gap:7px;margin-top:5px;font:900 15px 'Archivo';color:#141414;"><span style="width:11px;height:11px;background:#141414;border-radius:2px;"></span>Off the heat</div>
          </div>
        ` : ``}
      </div>
    </div>

    <!-- ░░ MAIN ░░ -->
    <div style="flex:1;min-width:0;display:flex;flex-direction:column;">

      <div style="flex:none;border-bottom:4px solid #141414;background:linear-gradient(108deg,#A9D4F5 0%,#A6E3C1 24%,#FBE08C 48%,#FFC4A3 70%,#F6AFD4 100%);height:18px;"></div>

      <div style="flex:1;padding:28px;">

        <!-- ═══ HOME ═══ -->
        ${x.vHome ? `
          <div>
            <div style="margin:0 0 18px;">
              <span style="font:700 11px 'Space Mono',monospace;letter-spacing:1.5px;text-transform:uppercase;color:#141414;opacity:.55;">Fresh pot. Served warm.</span>
              <div style="display:flex;gap:22px;align-items:flex-end;margin-top:4px;">
                <h2 style="flex:1;min-width:0;font:900 32px 'Archivo';letter-spacing:-.5px;color:#141414;margin:0;">Your Brand</h2>
                <h2 style="width:316px;flex:none;font:900 32px 'Archivo';letter-spacing:-.5px;color:#141414;margin:0;">The Machine</h2>
              </div>
            </div>

            <div style="display:flex;gap:22px;align-items:stretch;">
              <div style="flex:1;min-width:0;background:#FBE08C;border:4px solid #141414;border-radius:18px;box-shadow:8px 8px 0 #141414;padding:24px;display:flex;flex-direction:column;">
                <div style="display:flex;gap:20px;margin-bottom:26px;">
                  <div style="width:120px;height:120px;flex:none;background:repeating-linear-gradient(45deg,#fff,#fff 9px,#f0e6c8 9px,#f0e6c8 18px);border:3px solid #141414;border-radius:14px;display:flex;align-items:center;justify-content:center;text-align:center;font:700 10px 'Space Mono',monospace;color:#141414;opacity:.65;box-shadow:4px 4px 0 #141414;">BRAND<br>LOGO</div>
                  <div style="flex:1;min-width:0;">
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                      <h2 style="font:900 28px 'Archivo';color:#141414;margin:0;">${esc(x.companyName)}</h2>
                      ${x.sending ? `<span style="font:800 11px 'Space Mono',monospace;background:#A6E3C1;border:2.5px solid #141414;border-radius:999px;padding:3px 10px;">☕ STEEPING</span>` : `<span style="font:800 11px 'Space Mono',monospace;background:#FF9D7E;border:2.5px solid #141414;border-radius:999px;padding:3px 10px;">▪ OFF THE HEAT</span>`}
                    </div>
                    <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap;">
                      <div style="background:#fff;border:3px solid #141414;border-radius:11px;padding:9px 15px;text-align:center;box-shadow:3px 3px 0 #141414;"><div style="font:900 24px 'Archivo';color:#141414;">${x.statPoured}</div><div style="font:700 10px 'Space Mono',monospace;opacity:.7;">POURED</div></div>
                      <div style="background:#fff;border:3px solid #141414;border-radius:11px;padding:9px 15px;text-align:center;box-shadow:3px 3px 0 #141414;"><div style="font:900 24px 'Archivo';color:#141414;">${x.statSteeping}</div><div style="font:700 10px 'Space Mono',monospace;opacity:.7;">STEEPING</div></div>
                      <div style="background:#fff;border:3px solid #141414;border-radius:11px;padding:9px 15px;text-align:center;box-shadow:3px 3px 0 #141414;"><div style="font:900 24px 'Archivo';color:#141414;">${x.statSpilled}</div><div style="font:700 10px 'Space Mono',monospace;opacity:.7;">SPILLED</div></div>
                      <div style="background:#fff;border:3px solid #141414;border-radius:11px;padding:9px 15px;text-align:center;box-shadow:3px 3px 0 #141414;"><div style="font:900 24px 'Archivo';color:#141414;">${x.leadCount}</div><div style="font:700 10px 'Space Mono',monospace;opacity:.7;">BEANS</div></div>
                    </div>
                  </div>
                </div>
                <div style="margin-top:auto;background:#fff;border:3px solid #141414;border-radius:12px;box-shadow:3px 3px 0 #141414;padding:13px 15px;display:flex;align-items:center;gap:15px;">
                  <div style="position:relative;width:50px;height:58px;flex:none;">
                    <div style="position:absolute;inset:0;background:#FBF3DE;border:3px solid #141414;border-radius:6px 6px 15px 15px;overflow:hidden;">
                      <div style="position:absolute;left:0;right:0;bottom:0;height:29%;background:#8B5E3C;border-top:2px solid #6f4e37;"></div>
                    </div>
                    <div style="position:absolute;top:8px;right:-9px;width:14px;height:20px;border:3px solid #141414;border-left:none;border-radius:0 8px 8px 0;"></div>
                  </div>
                  <div style="flex:1;min-width:0;">
                    <div style="display:flex;justify-content:space-between;align-items:baseline;"><span style="font:800 14px 'Archivo';color:#141414;">Slow steep</span><span style="font:700 11px 'Space Mono',monospace;opacity:.7;">${x.warmupOn ? `DAY ${x.steepDay}` : 'WARM-UP OFF'}</span></div>
                    <div style="font:500 12px 'Space Grotesk';opacity:.65;margin-top:3px;">${x.warmupOn ? `Never rushed, never scorched. Ramping gently toward ${x.dailyCap}/day.` : `Sending up to ${x.dailyCap}/day — no warm-up ramp.`}</div>
                  </div>
                </div>
              </div>

              <div style="width:316px;flex:none;display:flex;flex-direction:column;gap:14px;justify-content:space-between;">
                ${x.connections.map(c => `
                  <div style="display:flex;align-items:center;gap:13px;background:#fff;border:3px solid #141414;border-radius:13px;box-shadow:5px 5px 0 #141414;padding:15px;">
                    <span style="width:42px;height:42px;flex:none;background:${c.color};border:3px solid #141414;border-radius:10px;display:flex;align-items:center;justify-content:center;font:900 18px 'Archivo';">${c.icon}</span>
                    <div style="flex:1;min-width:0;"><div style="font:800 15px 'Archivo';color:#141414;">${c.name}</div><div style="font:500 12px 'Space Grotesk';opacity:.6;">${c.sub}</div></div>
                    <span style="font:800 11px 'Space Mono',monospace;color:#141414;background:#A6E3C1;border:2.5px solid #141414;border-radius:999px;padding:3px 9px;">✓</span>
                  </div>
                `).join('')}
              </div>
            </div>

            <div style="display:flex;align-items:center;justify-content:flex-start;gap:16px;margin:30px 0 14px;">
              <h2 style="font:900 30px 'Archivo';letter-spacing:-.5px;color:#141414;margin:0;">The Pot</h2>
              <div role="button" data-act="goLeads" style="font:800 13px 'Archivo';color:#141414;background:#fff;border:3px solid #141414;border-radius:999px;padding:8px 16px;cursor:pointer;box-shadow:3px 3px 0 #141414;" data-hover="transform:translate(2px,2px);box-shadow:1px 1px 0 #141414;">View the full pot →</div>
            </div>

            <div style="display:flex;flex-direction:row-reverse;gap:22px;align-items:stretch;">
              <div style="width:268px;flex:none;background:#F6AFD4;border:4px solid #141414;border-radius:16px;box-shadow:7px 7px 0 #141414;padding:20px;">
                <div style="display:flex;align-items:center;justify-content:space-between;">
                  <span style="font:900 32px 'Archivo';color:#141414;">${x.statPoured}</span>
                  <div role="button" data-act="goLeads" style="font:800 12px 'Archivo';background:#fff;border:2.5px solid #141414;border-radius:999px;padding:6px 13px;cursor:pointer;box-shadow:2px 2px 0 #141414;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">See stats</div>
                </div>
                <div style="font:600 13px 'Space Grotesk';color:#141414;margin-top:2px;">cups poured so far</div>
                <div style="margin-top:16px;display:flex;flex-direction:column;gap:8px;">
                  ${x.funnel.map(row => `
                    <div><div style="display:flex;justify-content:space-between;font:700 12px 'Space Grotesk';margin-bottom:3px;"><span>${row.label}</span><span>${row.value}</span></div><div style="height:11px;background:#fff;border:2px solid #141414;border-radius:999px;overflow:hidden;"><div style="height:100%;width:${row.pct};background:#8B5E3C;"></div></div></div>
                  `).join('')}
                </div>
              </div>

              <div style="flex:1;min-width:0;background:#fff;border:4px solid #141414;border-radius:16px;box-shadow:7px 7px 0 #141414;overflow:hidden;">
                ${x.hasLeads ? `
                <div style="display:grid;grid-template-columns:1.6fr 1fr 1fr 1.4fr;background:#CBA6E9;border-bottom:3px solid #141414;padding:11px 16px;font:700 11px 'Space Mono',monospace;letter-spacing:.5px;color:#141414;">
                  <span>BUSINESS</span><span>CITY</span><span>STATUS</span><span>ACTIVITY</span>
                </div>
                ${x.leads.map(l => `
                  <div style="display:grid;grid-template-columns:1.6fr 1fr 1fr 1.4fr;align-items:center;padding:13px 16px;border-bottom:2px solid #f0e6c8;">
                    <span style="font:800 14px 'Archivo';color:#141414;">${esc(l.name)}</span>
                    <span style="font:500 13px 'Space Grotesk';opacity:.7;">${esc(l.city)}</span>
                    <span><span style="font:800 11px 'Space Mono',monospace;color:#141414;background:${l.color};border:2.5px solid #141414;border-radius:999px;padding:3px 9px;">${l.status}</span></span>
                    <span style="font:500 12px 'Space Grotesk';opacity:.7;">${esc(l.tag)}</span>
                  </div>
                `).join('')}
                ` : `
                <div style="padding:26px 22px;">
                  <div style="font:900 19px 'Archivo';color:#141414;margin-bottom:4px;">Nothing brewed yet ☕</div>
                  <div style="font:500 14px/1.5 'Space Grotesk';color:#141414;opacity:.7;margin-bottom:16px;">Your first batch pours when the brew runs. Want a peek now? Brew a taste test — sample beans, nothing sends.</div>
                  ${previewBlock(x)}
                </div>
                `}
              </div>
            </div>
          </div>
        ` : ``}

        <!-- ═══ THE POT (full leads) ═══ -->
        ${x.vLeads ? `
          <div>
            <h1 style="font:900 40px 'Archivo';letter-spacing:-1px;color:#141414;margin:0 0 6px;">The Pot</h1>
            <p style="font:500 16px 'Space Grotesk';opacity:.75;margin:0 0 18px;">Every bean we've brewed, and how warm it's gotten.</p>
            <div style="display:flex;gap:9px;margin-bottom:18px;flex-wrap:wrap;">
              ${x.filterChips.map(ch => `
                ${ch.active ? `<div role="button" data-act="setFilter" data-arg="${ch.key}" style="font:800 13px 'Archivo';background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:8px 16px;cursor:pointer;">${ch.label}</div>` : ``}
                ${ch.notActive ? `<div role="button" data-act="setFilter" data-arg="${ch.key}" style="font:800 13px 'Archivo';background:#fff;color:#141414;border:3px solid #141414;border-radius:999px;padding:8px 16px;cursor:pointer;box-shadow:2px 2px 0 #141414;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">${ch.label}</div>` : ``}
              `).join('')}
            </div>
            <div style="background:#fff;border:4px solid #141414;border-radius:16px;box-shadow:8px 8px 0 #141414;overflow:hidden;">
              ${x.hasLeads ? `
              <div style="display:grid;grid-template-columns:1.6fr 1fr 1fr 1.6fr;background:#CBA6E9;border-bottom:3px solid #141414;padding:13px 20px;font:700 11px 'Space Mono',monospace;letter-spacing:.5px;color:#141414;">
                <span>BUSINESS</span><span>CITY</span><span>STATUS</span><span>ACTIVITY</span>
              </div>
              ${x.filteredLeads.map(l => `
                <div style="display:grid;grid-template-columns:1.6fr 1fr 1fr 1.6fr;align-items:center;padding:16px 20px;border-bottom:2px solid #f0e6c8;" data-hover="background:#FFF7E0;">
                  <span style="font:800 16px 'Archivo';color:#141414;">${esc(l.name)}</span>
                  <span style="font:500 14px 'Space Grotesk';opacity:.7;">${esc(l.city)}</span>
                  <span><span style="font:800 11px 'Space Mono',monospace;color:#141414;background:${l.color};border:2.5px solid #141414;border-radius:999px;padding:4px 11px;">${l.status}</span></span>
                  <span style="font:500 13px 'Space Grotesk';opacity:.7;">${esc(l.tag)}</span>
                </div>
              `).join('')}
              ${x.filteredLeads.length === 0 ? `<div style="padding:24px 20px;font:600 14px 'Space Grotesk';color:#141414;opacity:.6;">No beans in this filter.</div>` : ``}
              ` : `
              <div style="padding:30px 24px;">
                <div style="font:900 21px 'Archivo';color:#141414;margin-bottom:5px;">The pot's empty ☕</div>
                <div style="font:500 14.5px/1.5 'Space Grotesk';color:#141414;opacity:.7;margin-bottom:18px;">Once the brew runs, every business it reaches shows up here — poured, steeping, or spilled. Brew a taste test to see what a batch looks like:</div>
                ${previewBlock(x)}
              </div>
              `}
            </div>
          </div>
        ` : ``}

        <!-- ═══ GUIDE ═══ -->
        ${x.vGuide ? `
          <div style="max-width:760px;">
            <h1 style="font:900 40px 'Archivo';letter-spacing:-1px;color:#141414;margin:0 0 6px;">Guide</h1>
            <p style="font:500 16px/1.45 'Space Grotesk';opacity:.8;margin:0 0 22px;">A two-minute read so you know exactly what's brewing under the hood.</p>
            <div style="display:flex;flex-direction:column;gap:18px;">
              <div style="background:#fff;border:4px solid #141414;border-radius:16px;box-shadow:7px 7px 0 #141414;overflow:hidden;">
                <div style="background:#FBE08C;border-bottom:3px solid #141414;padding:13px 18px;font:900 19px 'Archivo';">How the brew works</div>
                <div style="padding:18px;display:flex;flex-direction:column;gap:12px;">
                  <div style="display:flex;gap:12px;"><span style="font-size:20px;">🫘</span><span style="font:500 15px/1.45 'Space Grotesk';">Every morning Apify finds fresh beans — businesses that match your ideal customer.</span></div>
                  <div style="display:flex;gap:12px;"><span style="font-size:20px;">⚡</span><span style="font:500 15px/1.45 'Space Grotesk';">The barista writes each one a personal cup in your blend — never a template blast.</span></div>
                  <div style="display:flex;gap:12px;"><span style="font-size:20px;">☕</span><span style="font:500 15px/1.45 'Space Grotesk';">Replies land straight in your real Gmail. You just answer the warm ones.</span></div>
                </div>
              </div>
              <div style="background:#fff;border:4px solid #141414;border-radius:16px;box-shadow:7px 7px 0 #141414;overflow:hidden;">
                <div style="background:#FF9D7E;border-bottom:3px solid #141414;padding:13px 18px;font:900 19px 'Archivo';">Why slow steep matters</div>
                <div style="padding:18px;"><p style="font:500 15px/1.55 'Space Grotesk';margin:0;">Good cold brew is never rushed — and neither is good outreach. Brand-new senders that blast 50 emails on day one get flagged as spam. The slow-steep ramp starts you small and builds up gently, so inbox providers learn to trust you. Slow steep, never scorched — that's how you stay out of spam jail.</p></div>
              </div>
              <div style="background:#fff;border:4px solid #141414;border-radius:16px;box-shadow:7px 7px 0 #141414;overflow:hidden;">
                <div style="background:#A6E3C1;border-bottom:3px solid #141414;padding:13px 18px;font:900 19px 'Archivo';">What actually gets replies</div>
                <div style="padding:18px;display:flex;flex-direction:column;gap:11px;">
                  <div style="display:flex;gap:11px;"><span>✦</span><span style="font:500 15px/1.4 'Space Grotesk';">Open with one specific, true thing you noticed about them — never fabricated.</span></div>
                  <div style="display:flex;gap:11px;"><span>✦</span><span style="font:500 15px/1.4 'Space Grotesk';">Keep it under 90 words. Nobody reads a wall of text.</span></div>
                  <div style="display:flex;gap:11px;"><span>✦</span><span style="font:500 15px/1.4 'Space Grotesk';">One clear, easy ask — not three.</span></div>
                  <div style="display:flex;gap:11px;"><span>✦</span><span style="font:500 15px/1.4 'Space Grotesk';">Sound like a human. Your blend already does. ✓</span></div>
                </div>
              </div>
            </div>
          </div>
        ` : ``}

        <!-- ═══ SETTINGS ═══ -->
        ${x.vSettings ? `

          ${x.settingsGrid ? `
            <div>
              <h1 style="font:900 40px 'Archivo';letter-spacing:-1px;color:#141414;margin:0 0 6px;">Settings</h1>
              <p style="font:500 16px 'Space Grotesk';opacity:.8;margin:0 0 22px;">Everything that makes your brew yours. Each opens its own page — tune one thing at a time.</p>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
                ${x.settings.map(row => `
                  <div role="button" data-act="openSetting" data-arg="${row.key}" style="cursor:pointer;background:#fff;border:4px solid #141414;border-radius:15px;box-shadow:6px 6px 0 #141414;padding:18px;display:flex;align-items:center;gap:14px;" data-hover="transform:translate(2px,2px);box-shadow:4px 4px 0 #141414;">
                    <span style="width:46px;height:46px;flex:none;background:${row.color};border:3px solid #141414;border-radius:11px;display:flex;align-items:center;justify-content:center;font-size:20px;">${row.icon}</span>
                    <div style="flex:1;min-width:0;"><div style="font:800 17px 'Archivo';color:#141414;">${row.label}</div><div style="font:500 13px 'Space Grotesk';opacity:.65;margin-top:2px;">${row.value}</div></div>
                    <span style="font:900 14px 'Archivo';background:#FBF3DE;border:2.5px solid #141414;border-radius:999px;padding:5px 13px;">Edit</span>
                  </div>
                `).join('')}
              </div>
              <div role="button" data-act="replay" style="cursor:pointer;display:inline-flex;margin-top:18px;font:800 13px 'Archivo';color:#141414;background:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:11px 18px;box-shadow:3px 3px 0 #141414;" data-hover="transform:translate(2px,2px);box-shadow:1px 1px 0 #141414;">↺ Replay the Cold Brew tour</div>
            </div>
          ` : ``}

          <!-- Your Blend -->
          ${x.pBrand ? `
            <div style="max-width:680px;">
              <div role="button" data-act="backToSettings" style="display:inline-flex;font:800 12px 'Archivo';background:#fff;border:3px solid #141414;border-radius:999px;padding:7px 14px;cursor:pointer;box-shadow:2px 2px 0 #141414;margin-bottom:16px;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">← All settings</div>
              <h1 style="font:900 34px 'Archivo';letter-spacing:-.5px;color:#141414;margin:0 0 6px;">Your Blend</h1>
              <p style="font:500 15px 'Space Grotesk';opacity:.75;margin:0 0 18px;">How you sound and what you're about. Your barista pulled this from your site — edit anything that's not you. Every cup tastes like this.</p>
              <textarea id="cb-blend" data-keep="cb-blend" placeholder="How you sound — warm, plain-spoken, no jargon…" style="width:100%;height:240px;resize:none;font:500 15px/1.55 'Space Grotesk';color:#141414;background:#fff;border:4px solid #141414;border-radius:14px;box-shadow:6px 6px 0 #141414;padding:16px;outline:none;">${esc(x.cfgBlend)}</textarea>
              ${x.saveErr ? connError(x.saveErr) : ``}
              <div role="button" data-act="saveBlend" style="display:inline-block;margin-top:18px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:13px 28px;font:800 15px 'Archivo';cursor:${x.saving === 'brand' ? 'default' : 'pointer'};opacity:${x.saving === 'brand' ? '.6' : '1'};box-shadow:4px 4px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #FF9D7E;">${x.saving === 'brand' ? 'Saving…' : 'Save changes'}</div>
            </div>
          ` : ``}

          <!-- The Barista -->
          ${x.pEmail ? `
            <div style="max-width:680px;">
              <div role="button" data-act="backToSettings" style="display:inline-flex;font:800 12px 'Archivo';background:#fff;border:3px solid #141414;border-radius:999px;padding:7px 14px;cursor:pointer;box-shadow:2px 2px 0 #141414;margin-bottom:16px;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">← All settings</div>
              <h1 style="font:900 34px 'Archivo';letter-spacing:-.5px;color:#141414;margin:0 0 6px;">The Barista</h1>
              <p style="font:500 15px 'Space Grotesk';opacity:.75;margin:0 0 18px;">How your barista writes the <b>opener</b> — the one personal line at the top of every email. The rest of the cup is your fixed template (in The Beans). These tune that opener for every future send.</p>
              <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:8px;">OPENER LENGTH</label>
              <div style="display:flex;gap:9px;margin-bottom:18px;">
                ${x.lenOptions.map(o => `
                  ${o.active ? `<div role="button" data-act="setLen" data-arg="${o.key}" style="font:800 13px 'Archivo';background:#A6E3C1;color:#141414;border:3px solid #141414;border-radius:999px;padding:9px 20px;cursor:pointer;box-shadow:3px 3px 0 #141414;">${o.label}</div>` : ``}
                  ${o.notActive ? `<div role="button" data-act="setLen" data-arg="${o.key}" style="font:800 13px 'Archivo';background:#fff;color:#141414;border:3px solid #141414;border-radius:999px;padding:9px 20px;cursor:pointer;box-shadow:2px 2px 0 #141414;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">${o.label}</div>` : ``}
                `).join('')}
              </div>
              <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:8px;">EXTRA GUIDANCE <span style="opacity:.5;">(optional)</span></label>
              <textarea id="cb-barista" data-keep="cb-barista" placeholder="Anything to steer the opener — e.g. 'always mention their city', 'never guess what they offer', 'lead with their rating'." style="width:100%;height:180px;resize:none;font:500 14.5px/1.55 'Space Grotesk';color:#141414;background:#fff;border:4px solid #141414;border-radius:14px;box-shadow:6px 6px 0 #141414;padding:16px;outline:none;">${esc(x.cfgGuidance)}</textarea>
              <div style="font:500 12px/1.45 'Space Grotesk';color:#141414;opacity:.6;margin-top:8px;">The honesty rules (never make up facts, no buzzwords, one specific true hook) are always on — these add to them, they can't switch them off.</div>
              ${x.saveErr ? connError(x.saveErr) : ``}
              <div role="button" data-act="saveBarista" style="display:inline-block;margin-top:18px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:13px 28px;font:800 15px 'Archivo';cursor:${x.saving === 'barista' ? 'default' : 'pointer'};opacity:${x.saving === 'barista' ? '.6' : '1'};box-shadow:4px 4px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #FF9D7E;">${x.saving === 'barista' ? 'Saving…' : 'Save changes'}</div>
            </div>
          ` : ``}

          <!-- The Beans -->
          ${x.pWho ? `
            <div style="max-width:560px;">
              <div role="button" data-act="backToSettings" style="display:inline-flex;font:800 12px 'Archivo';background:#fff;border:3px solid #141414;border-radius:999px;padding:7px 14px;cursor:pointer;box-shadow:2px 2px 0 #141414;margin-bottom:16px;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">← All settings</div>
              <h1 style="font:900 34px 'Archivo';letter-spacing:-.5px;color:#141414;margin:0 0 6px;">The Beans</h1>
              <p style="font:500 15px 'Space Grotesk';opacity:.75;margin:0 0 18px;">The kind of business we hunt for, and how many fresh beans to add each week.</p>
              <div style="display:flex;flex-direction:column;gap:15px;">
                <div>
                  <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:6px;">BUSINESS TYPE <span style="opacity:.5;">(what we search for)</span></label>
                  <input id="cb-biztype" data-keep="cb-biztype" type="text" value="${esc(x.cfgBizType)}" placeholder="med spa" style="width:100%;font:600 15px 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:4px 4px 0 #141414;padding:12px 14px;outline:none;">
                </div>
                <div>
                  <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:6px;">CITY</label>
                  <input id="cb-city" data-keep="cb-city" type="text" value="${esc(x.cfgCity)}" placeholder="Austin, TX" style="width:100%;font:600 15px 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:4px 4px 0 #141414;padding:12px 14px;outline:none;">
                </div>
                <div>
                  <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:6px;">DAILY CAP <span style="opacity:.5;">(emails per day)</span></label>
                  <div style="display:flex;align-items:center;gap:12px;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:4px 4px 0 #141414;padding:8px 12px;">
                    <div role="button" data-act="capDown" style="width:40px;height:40px;flex:none;background:#FBE08C;border:3px solid #141414;border-radius:8px;font:900 24px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">−</div>
                    <div style="flex:1;text-align:center;font:900 26px 'Archivo';color:#141414;">${x.dailyCap}</div>
                    <div role="button" data-act="capUp" style="width:40px;height:40px;flex:none;background:#A6E3C1;border:3px solid #141414;border-radius:8px;font:900 24px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">+</div>
                  </div>
                </div>
                <input type="file" id="cb-file-4" data-upload="4" accept=".csv,text/csv" multiple style="display:none;">
                <div role="button" data-act="pickFiles" data-arg="4" data-drop="4" style="cursor:pointer;background:#fff;border:3px dashed #141414;border-radius:12px;padding:18px 16px;text-align:center;" data-hover="background:#FFF7E0;">
                  <div style="font:800 15px 'Archivo';color:#141414;">${x.obUploading4 ? 'Uploading…' : '⤓ Have a customer list?'}</div>
                  <div style="font:500 13px 'Space Grotesk';color:#141414;opacity:.6;margin-top:3px;">Drop a CSV (or click) to keep it in your project — leads are found by the search above</div>
                </div>
                ${x.uploadErr ? connError(x.uploadErr) : ``}
              </div>
              ${x.saveErr ? connError(x.saveErr) : ``}
              <div role="button" data-act="saveBeans" style="display:inline-block;margin-top:18px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:13px 28px;font:800 15px 'Archivo';cursor:${x.saving === 'who' ? 'default' : 'pointer'};opacity:${x.saving === 'who' ? '.6' : '1'};box-shadow:4px 4px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #FF9D7E;">${x.saving === 'who' ? 'Saving…' : 'Save changes'}</div>
            </div>
          ` : ``}

          <!-- The Steep -->
          ${x.pSchedule ? `
            <div style="max-width:560px;">
              <div role="button" data-act="backToSettings" style="display:inline-flex;font:800 12px 'Archivo';background:#fff;border:3px solid #141414;border-radius:999px;padding:7px 14px;cursor:pointer;box-shadow:2px 2px 0 #141414;margin-bottom:16px;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">← All settings</div>
              <h1 style="font:900 34px 'Archivo';letter-spacing:-.5px;color:#141414;margin:0 0 6px;">The Steep</h1>
              <p style="font:500 15px 'Space Grotesk';opacity:.75;margin:0 0 18px;">When it pours, how much, and the master on/off switch.</p>
              <div style="display:flex;flex-direction:column;gap:15px;">
                <div style="background:#A6E3C1;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:15px;">
                  <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:8px;">POUR WINDOW <span style="opacity:.55;font-weight:400;">· set by your daily schedule</span></label>
                  <div style="display:flex;align-items:center;gap:10px;">
                    <input type="text" value="9:00 AM" disabled title="Runs on your daily schedule — change it in the workflow cron" style="opacity:.6;cursor:not-allowed;flex:1;font:800 16px 'Archivo';text-align:center;color:#141414;background:#fff;border:3px solid #141414;border-radius:9px;padding:10px;outline:none;">
                    <span style="font:900 18px 'Archivo';">→</span>
                    <input type="text" value="5:00 PM" disabled title="Runs on your daily schedule — change it in the workflow cron" style="opacity:.6;cursor:not-allowed;flex:1;font:800 16px 'Archivo';text-align:center;color:#141414;background:#fff;border:3px solid #141414;border-radius:9px;padding:10px;outline:none;">
                  </div>
                </div>
                <div style="background:#FBE08C;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:15px;">
                  <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:8px;">DAILY CAP</label>
                  <div style="display:flex;align-items:center;gap:12px;">
                    <div role="button" data-act="capDown" style="width:40px;height:40px;flex:none;background:#fff;border:3px solid #141414;border-radius:8px;font:900 24px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">−</div>
                    <div style="flex:1;text-align:center;font:900 28px 'Archivo';color:#141414;">${x.dailyCap} <span style="font:600 14px 'Space Grotesk';opacity:.6;">cups / day</span></div>
                    <div role="button" data-act="capUp" style="width:40px;height:40px;flex:none;background:#fff;border:3px solid #141414;border-radius:8px;font:900 24px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">+</div>
                  </div>
                </div>
                <div role="button" data-act="toggleWarmup" style="cursor:pointer;background:#F6AFD4;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:15px;display:flex;align-items:center;gap:13px;">
                  <div>
                    <div style="font:900 17px 'Archivo';color:#141414;">Slow steep <span style="font:600 13px 'Space Grotesk';opacity:.65;">(warm-up)</span></div>
                    <div style="font:500 13px/1.35 'Space Grotesk';color:#141414;opacity:.75;">Start slow & ramp gently so inboxes trust you. Never scorched.</div>
                  </div>
                  <div style="margin-left:auto;width:58px;height:32px;flex:none;border:3px solid #141414;border-radius:999px;background:${x.warmupTrack};position:relative;transition:background .2s;">
                    <div style="position:absolute;top:1px;left:${x.warmupKnob};width:24px;height:24px;background:#141414;border-radius:50%;transition:left .2s;"></div>
                  </div>
                </div>
                <div style="border-top:3px solid #f0e6c8;margin-top:4px;padding-top:16px;">
                  <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:8px;">MASTER SWITCH</label>
                  ${x.sending ? `
                    <div role="button" data-act="askPause" style="width:100%;text-align:center;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:14px;font:800 16px 'Archivo';cursor:pointer;box-shadow:4px 4px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #FF9D7E;">❙❙ Take the pot off the heat</div>
                  ` : ``}
                  ${x.paused ? `
                    <div role="button" data-act="togglePause" style="width:100%;text-align:center;background:#A6E3C1;color:#141414;border:3px solid #141414;border-radius:999px;padding:14px;font:800 16px 'Archivo';cursor:pointer;box-shadow:4px 4px 0 #141414;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #141414;">▶ Back on the heat</div>
                  ` : ``}
                </div>
              </div>
            </div>
          ` : ``}

          <!-- The Machine -->
          ${x.pConnections ? `
            <div style="max-width:600px;">
              <div role="button" data-act="backToSettings" style="display:inline-flex;font:800 12px 'Archivo';background:#fff;border:3px solid #141414;border-radius:999px;padding:7px 14px;cursor:pointer;box-shadow:2px 2px 0 #141414;margin-bottom:16px;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">← All settings</div>
              <h1 style="font:900 34px 'Archivo';letter-spacing:-.5px;color:#141414;margin:0 0 6px;">The Machine</h1>
              <p style="font:500 15px 'Space Grotesk';opacity:.75;margin:0 0 18px;">The three keys that make it run — grind, brew, pour. Paste a new one anytime to rotate it.</p>
              <div style="display:flex;flex-direction:column;gap:13px;">
                ${machineCard('apify', x)}
                ${machineCard('anthropic', x)}
                ${machineCard('gmail', x)}
              </div>
              <div style="margin-top:14px;">${installReveal(x)}</div>
              <div role="button" data-act="backToSettings" style="display:inline-block;margin-top:18px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:13px 28px;font:800 15px 'Archivo';cursor:pointer;box-shadow:4px 4px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #FF9D7E;">Done</div>
            </div>
          ` : ``}

          <!-- Unsubscribe footer -->
          ${x.pFooter ? `
            <div style="max-width:600px;">
              <div role="button" data-act="backToSettings" style="display:inline-flex;font:800 12px 'Archivo';background:#fff;border:3px solid #141414;border-radius:999px;padding:7px 14px;cursor:pointer;box-shadow:2px 2px 0 #141414;margin-bottom:16px;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">← All settings</div>
              <h1 style="font:900 34px 'Archivo';letter-spacing:-.5px;color:#141414;margin:0 0 6px;">Unsubscribe footer</h1>
              <p style="font:500 15px 'Space Grotesk';opacity:.75;margin:0 0 18px;">Added to the bottom of every cup — it keeps you compliant and trustworthy.</p>
              <textarea id="cb-footer" data-keep="cb-footer" placeholder="Not a fit? Reply STOP and you won't hear from me again." style="width:100%;height:140px;resize:none;font:500 14.5px/1.55 'Space Grotesk';color:#141414;background:#fff;border:4px solid #141414;border-radius:14px;box-shadow:6px 6px 0 #141414;padding:16px;outline:none;">${esc(x.cfgFooter)}</textarea>
              ${x.saveErr ? connError(x.saveErr) : ``}
              <div role="button" data-act="saveFooter" style="display:inline-block;margin-top:18px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:13px 28px;font:800 15px 'Archivo';cursor:${x.saving === 'footer' ? 'default' : 'pointer'};opacity:${x.saving === 'footer' ? '.6' : '1'};box-shadow:4px 4px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #FF9D7E;">${x.saving === 'footer' ? 'Saving…' : 'Save changes'}</div>
            </div>
          ` : ``}

        ` : ``}

      </div>
    </div>

    <!-- breakup confirm modal -->
    ${x.confirmPause ? `
      <div style="position:absolute;inset:0;z-index:50;background:rgba(20,20,20,.55);display:flex;align-items:center;justify-content:center;padding:32px;">
        <div style="width:430px;max-width:100%;background:#fff;border:4px solid #141414;border-radius:20px;box-shadow:10px 10px 0 #141414;padding:32px 28px;text-align:center;">
          <div style="font:900 56px 'Archivo';line-height:1;">💔</div>
          <h2 style="font:900 27px/1.08 'Archivo';letter-spacing:-.5px;color:#141414;margin:14px 0 0;">Are you sure you want to do this?</h2>
          <p style="font:700 17px 'Space Grotesk';color:#141414;opacity:.8;margin:8px 0 0;">Are we… breaking up?</p>
          <p style="font:500 14px/1.45 'Space Grotesk';color:#141414;opacity:.6;margin:13px 0 0;">Taking the pot off the heat stops all outreach until you switch it back on. Your leads are gonna miss you.</p>
          <div style="display:flex;gap:11px;margin-top:24px;">
            <div role="button" data-act="cancelPause" style="flex:1;text-align:center;background:#A6E3C1;color:#141414;border:3px solid #141414;border-radius:999px;padding:13px;font:800 14px 'Archivo';cursor:pointer;box-shadow:3px 3px 0 #141414;" data-hover="transform:translate(2px,2px);box-shadow:1px 1px 0 #141414;">No, we're good 💚</div>
            <div role="button" data-act="confirmPauseDo" style="flex:1;text-align:center;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:13px;font:800 14px 'Archivo';cursor:pointer;box-shadow:3px 3px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:1px 1px 0 #FF9D7E;">Yes, off the heat 💔</div>
          </div>
        </div>
      </div>
    ` : ``}

    </div>
    ` : ``}

  </div>
</div>
`;
}

// ══════════════════════════════════════════════════════════════════════════
// MOBILE — single-column phone layout (≤760px). Same state/handlers/Connect
// helpers as desktop; just a different shell. Ported from the mobile .dc.html.
// ══════════════════════════════════════════════════════════════════════════
function mobileView(x) {
  return `
<div style="min-height:100vh;width:100%;background:#FBF3DE;background-image:radial-gradient(#e7d8af 1.6px,transparent 1.6px);background-size:22px 22px;display:flex;justify-content:center;">
  <div style="width:100%;max-width:480px;height:100vh;height:100dvh;display:flex;flex-direction:column;background:#FBF3DE;border-left:3px solid #141414;border-right:3px solid #141414;overflow:hidden;position:relative;">

    <!-- title bar -->
    <div style="background:#CBA6E9;border-bottom:3px solid #141414;padding:10px 15px;display:flex;align-items:center;gap:9px;flex:none;">
      <span style="width:24px;height:26px;flex:none;display:flex;align-items:center;justify-content:center;"><svg width="22" height="26" viewBox="0 0 26 32" fill="none"><rect x="13.5" y="1" width="5" height="16" rx="2.5" transform="rotate(13 16 9)" fill="#F6AFD4" stroke="#141414" stroke-width="2"/><path d="M3.5 8 H22.5 L20.4 26.5 a3 3 0 0 1 -3 2.6 H9.1 a3 3 0 0 1 -3 -2.6 Z" fill="#FFFDF5" stroke="#141414" stroke-width="2.4" stroke-linejoin="round"/><path d="M5 15.5 H21 L20.4 26.5 a3 3 0 0 1 -3 2.6 H9.1 a3 3 0 0 1 -3 -2.6 Z" fill="#8B5E3C"/><line x1="4.4" y1="15.5" x2="21.6" y2="15.5" stroke="#141414" stroke-width="2"/></svg></span>
      <span style="font:900 14px 'Archivo';letter-spacing:-.2px;color:#141414;">Cold Brew</span>
    </div>

    ${x.onboarding ? `
      <div style="padding:14px 18px 0;flex:none;">
        <div style="display:flex;align-items:center;justify-content:space-between;min-height:30px;">
          ${x.obCanBack ? `<div role="button" data-act="obBack" style="font:700 12px 'Space Mono',monospace;color:#141414;background:#fff;border:2px solid #141414;border-radius:999px;padding:5px 12px;cursor:pointer;box-shadow:2px 2px 0 #141414;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">← Back</div>` : `<span></span>`}
          <div style="display:flex;align-items:center;gap:12px;">
            <span style="font:700 11px 'Space Mono',monospace;letter-spacing:1px;color:#141414;opacity:.6;">STEP ${x.obStepNum} / 9</span>
            <div role="button" data-act="obSkip" style="font:700 11px 'Space Mono',monospace;color:#141414;opacity:.5;cursor:pointer;" data-hover="opacity:1;">Skip →</div>
          </div>
        </div>
        <div style="margin-top:11px;display:flex;align-items:center;gap:8px;">
          <span style="font-size:16px;line-height:1;flex:none;">☕</span>
          <div style="flex:1;height:14px;background:#fff;border:2.5px solid #141414;border-radius:999px;overflow:hidden;box-shadow:3px 3px 0 #141414;">
            <div style="height:100%;width:${x.progressPct};background:#8B5E3C;border-right:2.5px solid #141414;transition:width .35s cubic-bezier(.3,1.3,.5,1);"></div>
          </div>
        </div>
      </div>
    ` : ``}

    <div class="oa-scroll" style="flex:1;overflow-y:auto;padding:22px 18px 24px;">
      ${x.onboarding ? mobileSteps(x) : ``}
      ${x.app ? mobileApp(x) : ``}
    </div>

    ${x.onboarding && x.obShowCTA ? `
      <div style="flex:none;border-top:3px solid #141414;background:#FBF3DE;padding:15px 18px;">
        <div role="button" data-act="obPrimary" style="text-align:center;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:16px;font:800 17px 'Archivo';cursor:pointer;box-shadow:5px 5px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:3px 3px 0 #FF9D7E;" data-active="transform:translate(5px,5px);box-shadow:0 0 0 #FF9D7E;">${x.obPrimaryLabel}</div>
      </div>
    ` : ``}

    ${x.app ? mobileNav(x) : ``}

    ${x.confirmPause ? `
      <div style="position:absolute;inset:0;z-index:50;background:rgba(20,20,20,.55);display:flex;align-items:center;justify-content:center;padding:24px;">
        <div style="width:100%;background:#fff;border:4px solid #141414;border-radius:20px;box-shadow:8px 8px 0 #141414;padding:28px 22px;text-align:center;">
          <div style="font:900 48px 'Archivo';line-height:1;">💔</div>
          <h2 style="font:900 24px/1.08 'Archivo';letter-spacing:-.5px;color:#141414;margin:12px 0 0;">Are you sure you want to do this?</h2>
          <p style="font:700 16px 'Space Grotesk';color:#141414;opacity:.8;margin:7px 0 0;">Are we… breaking up?</p>
          <p style="font:500 13.5px/1.45 'Space Grotesk';color:#141414;opacity:.6;margin:11px 0 0;">Taking the pot off the heat stops all outreach until you switch it back on. Your leads are gonna miss you.</p>
          <div style="display:flex;flex-direction:column;gap:9px;margin-top:20px;">
            <div role="button" data-act="cancelPause" style="text-align:center;background:#A6E3C1;color:#141414;border:3px solid #141414;border-radius:999px;padding:13px;font:800 14px 'Archivo';cursor:pointer;box-shadow:3px 3px 0 #141414;" data-hover="transform:translate(2px,2px);box-shadow:1px 1px 0 #141414;">No, we're good 💚</div>
            <div role="button" data-act="confirmPauseDo" style="text-align:center;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:13px;font:800 14px 'Archivo';cursor:pointer;box-shadow:3px 3px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:1px 1px 0 #FF9D7E;">Yes, off the heat 💔</div>
          </div>
        </div>
      </div>
    ` : ``}
  </div>
</div>`;
}

// ── mobile onboarding steps ──
function mobileSteps(x) {
  const eyebrow = (t) => `<span style="font:700 11px 'Space Mono',monospace;letter-spacing:1.5px;text-transform:uppercase;color:#141414;opacity:.6;">${t}</span>`;
  const h1 = (t) => `<h1 style="font:900 30px/1 'Archivo';letter-spacing:-.5px;color:#141414;margin:6px 0 0;">${t}</h1>`;
  const p = (t) => `<p style="font:500 15px/1.4 'Space Grotesk';color:#141414;margin:8px 0 0;">${t}</p>`;
  return `
    ${x.obS0 ? `
      <div style="display:flex;flex-direction:column;gap:18px;">
        <div style="background:#FBE08C;border:3px solid #141414;border-radius:14px;box-shadow:6px 6px 0 #141414;padding:22px 20px;">
          ${eyebrow('An outreach machine you own')}
          <h1 style="font:900 36px/.96 'Archivo';letter-spacing:-1px;color:#141414;margin:8px 0 0;">Cold leads in. Warm replies out.</h1>
          <p style="font:500 16px/1.45 'Space Grotesk';color:#141414;margin:12px 0 0;">Cold Brew finds your people, writes to them <b>in your voice</b>, and sends from your own inbox — slow-steeped so you never land in spam.</p>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;align-items:center;gap:12px;background:#A6E3C1;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:13px 15px;"><span style="font-size:20px;">🫘</span><span style="font:600 15px 'Space Grotesk';color:#141414;">Brew up your brand — we pull <b>your blend</b></span></div>
          <div style="display:flex;align-items:center;gap:12px;background:#F6AFD4;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:13px 15px;"><span style="font-size:20px;">⚡</span><span style="font:600 15px 'Space Grotesk';color:#141414;">Blend up the message — the barista writes it</span></div>
          <div style="display:flex;align-items:center;gap:12px;background:#FF9D7E;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:13px 15px;"><span style="font-size:20px;">☕</span><span style="font:600 15px 'Space Grotesk';color:#141414;">Start the brew — warm replies land in your inbox</span></div>
        </div>
        <p style="font:700 13px 'Space Mono',monospace;color:#141414;opacity:.6;text-align:center;margin:2px 0 0;">≈ 10 min · zero code · pennies a cup</p>
      </div>
    ` : ``}

    ${x.obS1 ? `
      <div style="display:flex;flex-direction:column;gap:16px;">
        <div>${eyebrow('Pick your blend')}${h1('Drop your stuff')}${p("Drop in anything that shows who you are — we'll keep it in your project for reference. Your voice comes from what you write in <b>Your Blend</b> next.")}</div>
        <div>
          <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:6px;">YOUR WEBSITE</label>
          <input type="text" value="" placeholder="yoursite.com" style="width:100%;font:600 15px 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:4px 4px 0 #141414;padding:13px 14px;outline:none;box-sizing:border-box;">
        </div>
        <input type="file" id="cb-file-1" data-upload="1" multiple style="display:none;">
        <div role="button" data-act="pickFiles" data-arg="1" data-drop="1" style="cursor:pointer;background:#fff;border:3px dashed #141414;border-radius:14px;padding:24px 16px;text-align:center;" data-hover="background:#FFF7E0;">
          <div style="font:900 30px 'Archivo';color:#141414;">⤓</div>
          <div style="font:800 16px 'Archivo';color:#141414;margin-top:4px;">${x.obUploading1 ? 'Uploading…' : 'Drop files, or tap to pick'}</div>
          <div style="font:500 13px 'Space Grotesk';color:#141414;opacity:.6;margin-top:3px;">brand deck · about doc · a sample email</div>
        </div>
        ${x.obFiles1.map(f => `<div style="display:flex;align-items:center;gap:10px;background:#A6E3C1;border:3px solid #141414;border-radius:10px;box-shadow:3px 3px 0 #141414;padding:11px 13px;"><span style="font:900 16px 'Archivo';">✓</span><span style="font:600 14px 'Space Grotesk';color:#141414;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${f}</span><span style="font:700 11px 'Space Mono',monospace;opacity:.5;">attached</span></div>`).join('')}
        ${x.uploadErr ? connError(x.uploadErr) : ``}
      </div>
    ` : ``}

    ${x.obS2 ? `
      <div style="display:flex;flex-direction:column;gap:16px;">
        <div>${eyebrow('Wake the barista')}${h1('Connect your AI brain')}${p("This links your Anthropic account so the barista can write each email in your voice. Don't have a key yet? Let Claude grab it.")}</div>
        ${x.obAINot ? `
          <div style="background:#CBA6E9;border:3px solid #141414;border-radius:18px;box-shadow:6px 6px 0 #141414;padding:18px;">
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
              <div style="width:46px;height:46px;flex:none;background:#FFFDF5;border:3px solid #141414;border-radius:11px;display:flex;align-items:center;justify-content:center;font:900 22px 'Archivo';box-shadow:3px 3px 0 #141414;">⚡</div>
              <div><div style="font:900 16px 'Archivo';color:#141414;">Anthropic · Claude</div><div style="font:600 11px 'Space Mono',monospace;color:#141414;opacity:.6;">The barista's brain</div></div>
            </div>
            ${keyField('cb-key-anthropic', 'PASTE YOUR ANTHROPIC API KEY', 'sk-ant-...', 'password')}
            ${connError(x.connErr.anthropic)}
            <div role="button" data-act="saveAnthropic" style="display:block;text-align:center;margin-top:12px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:13px;font:800 15px 'Archivo';cursor:${x.connecting.anthropic ? 'default' : 'pointer'};opacity:${x.connecting.anthropic ? '.6' : '1'};box-shadow:4px 4px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #FF9D7E;">${x.connecting.anthropic ? 'Saving…' : 'Save key →'}</div>
            ${chromePrompt('anthropic', x)}
          </div>
          ${installReveal(x)}
        ` : ``}
        ${x.obAIYes ? `
          <div style="animation:oaPop .4s ease both;background:#A6E3C1;border:3px solid #141414;border-radius:18px;box-shadow:6px 6px 0 #141414;padding:22px 18px;">
            <div style="font:900 22px 'Archivo';color:#141414;margin-bottom:12px;">✨ Barista's awake.</div>
            <div style="display:flex;flex-direction:column;gap:9px;">
              <div style="display:flex;gap:9px;align-items:center;font:600 14px 'Space Grotesk';color:#141414;"><span>✓</span>Claude is connected</div>
              <div style="display:flex;gap:9px;align-items:center;font:600 14px 'Space Grotesk';color:#141414;"><span>✓</span>Ready to write in your voice</div>
              <div style="display:flex;gap:9px;align-items:center;font:600 14px 'Space Grotesk';color:#141414;"><span>✓</span>Nothing sends without your say-so</div>
            </div>
          </div>
          <p style="font:700 14px 'Space Mono',monospace;color:#141414;opacity:.6;margin:0;">Pouring the next step…</p>
        ` : ``}
      </div>
    ` : ``}

    ${x.obS3 ? `
      <div style="display:flex;flex-direction:column;gap:16px;min-height:100%;">
        <div>${eyebrow('Taste your blend')}${h1('Your Blend')}${p("Here's the voice your barista pulled from your stuff — every cup tastes like this. Edit anything that's not you.")}</div>
        <textarea id="cb-blend" data-keep="cb-blend" placeholder="How you sound — warm, plain-spoken, no jargon…" style="width:100%;flex:1;min-height:200px;resize:none;font:500 14.5px/1.5 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:12px;box-shadow:5px 5px 0 #141414;padding:14px;outline:none;box-sizing:border-box;">${esc(x.cfgBlend)}</textarea>
      </div>
    ` : ``}

    ${x.obS4 ? `
      <div style="display:flex;flex-direction:column;gap:15px;">
        <div>${eyebrow('Where to find the beans')}${h1('Who to reach')}${p("We guessed your ideal customer. Fix anything that's off.")}</div>
        <div><label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:6px;">BUSINESS TYPE</label><input id="cb-biztype" data-keep="cb-biztype" type="text" value="${esc(x.cfgBizType)}" placeholder="med spa" style="width:100%;font:600 15px 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:4px 4px 0 #141414;padding:12px 14px;outline:none;box-sizing:border-box;"></div>
        <div><label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:6px;">CITY</label><input id="cb-city" data-keep="cb-city" type="text" value="${esc(x.cfgCity)}" placeholder="Austin, TX" style="width:100%;font:600 15px 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:4px 4px 0 #141414;padding:12px 14px;outline:none;box-sizing:border-box;"></div>
        <div>
          <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:6px;">DAILY CAP <span style="opacity:.5;">(emails per day)</span></label>
          <div style="display:flex;align-items:center;gap:12px;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:4px 4px 0 #141414;padding:8px 12px;">
            <div role="button" data-act="capDown" style="width:38px;height:38px;flex:none;background:#FBE08C;border:3px solid #141414;border-radius:8px;font:900 22px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">−</div>
            <div style="flex:1;text-align:center;font:900 26px 'Archivo';color:#141414;">${x.dailyCap}</div>
            <div role="button" data-act="capUp" style="width:38px;height:38px;flex:none;background:#A6E3C1;border:3px solid #141414;border-radius:8px;font:900 22px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">+</div>
          </div>
        </div>
        <input type="file" id="cb-file-4" data-upload="4" accept=".csv,text/csv" multiple style="display:none;">
        <div role="button" data-act="pickFiles" data-arg="4" data-drop="4" style="cursor:pointer;background:#fff;border:3px dashed #141414;border-radius:12px;padding:18px 16px;text-align:center;" data-hover="background:#FFF7E0;">
          <div style="font:800 15px 'Archivo';color:#141414;">${x.obUploading4 ? 'Uploading…' : '⤓ Have a customer list?'}</div>
          <div style="font:500 13px 'Space Grotesk';color:#141414;opacity:.6;margin-top:3px;">Drop a CSV (or tap) to keep it in your project for reference</div>
        </div>
        ${x.obFiles4.map(f => `<div style="display:flex;align-items:center;gap:10px;background:#A6E3C1;border:3px solid #141414;border-radius:10px;box-shadow:3px 3px 0 #141414;padding:11px 13px;"><span style="font:900 16px 'Archivo';">✓</span><span style="font:600 14px 'Space Grotesk';color:#141414;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${f}</span><span style="font:700 11px 'Space Mono',monospace;opacity:.5;">attached</span></div>`).join('')}
        ${x.uploadErr ? connError(x.uploadErr) : ``}
      </div>
    ` : ``}

    ${x.obS5 ? `
      <div style="display:flex;flex-direction:column;gap:15px;">
        <div>${eyebrow('Plug in the machine')}${h1('Hook up the plumbing')}${p("One grinds the beans, one pours the cup. Paste each key — or let Claude grab it.")}</div>
        <div style="background:#FBE08C;border:3px solid #141414;border-radius:14px;box-shadow:5px 5px 0 #141414;padding:18px 16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
            <div><div style="font:900 19px 'Archivo';color:#141414;">Apify <span style="font:600 12px 'Space Grotesk';opacity:.6;">· the grinder</span></div><div style="font:500 13px 'Space Grotesk';color:#141414;opacity:.7;">Finds the fresh beans</div></div>
            ${x.obApifyYes ? `<span style="font:900 14px 'Archivo';color:#141414;background:#fff;border:3px solid #141414;border-radius:999px;padding:8px 16px;">✓ Done</span>` : ``}
          </div>
          ${x.obApifyNot ? `
            <div style="margin-top:13px;">
              ${keyField('cb-key-apify', 'PASTE YOUR APIFY API TOKEN', 'apify_api_...', 'password')}
              ${connError(x.connErr.apify)}
              <div role="button" data-act="saveApify" style="display:block;text-align:center;margin-top:11px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:11px;font:800 14px 'Archivo';cursor:${x.connecting.apify ? 'default' : 'pointer'};opacity:${x.connecting.apify ? '.6' : '1'};box-shadow:4px 4px 0 #141414;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #141414;">${x.connecting.apify ? 'Saving…' : 'Save token →'}</div>
              ${chromePrompt('apify', x)}
            </div>
          ` : ``}
        </div>
        <div style="background:#F6AFD4;border:3px solid #141414;border-radius:14px;box-shadow:5px 5px 0 #141414;padding:18px 16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
            <div><div style="font:900 19px 'Archivo';color:#141414;">Gmail <span style="font:600 12px 'Space Grotesk';opacity:.6;">· the pour</span></div><div style="font:500 13px 'Space Grotesk';color:#141414;opacity:.7;">Serves from your own address</div></div>
            ${x.obGmailYes ? `<span style="font:900 14px 'Archivo';color:#141414;background:#fff;border:3px solid #141414;border-radius:999px;padding:8px 16px;">✓ Done</span>` : ``}
          </div>
          ${x.obGmailNot ? `
            <div style="margin-top:13px;">
              ${keyField('cb-gmail-address', 'YOUR GMAIL ADDRESS', 'you@gmail.com', 'text')}
              <div style="height:10px;"></div>
              ${keyField('cb-gmail-pass', 'GMAIL APP PASSWORD', 'abcd efgh ijkl mnop', 'password')}
              <div style="font:500 11.5px/1.4 'Space Grotesk';color:#141414;opacity:.65;margin-top:6px;">An <b>app password</b> — not your login. Needs 2-step verification on.</div>
              ${connError(x.connErr.gmail)}
              <div role="button" data-act="saveGmail" style="display:block;text-align:center;margin-top:11px;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:11px;font:800 14px 'Archivo';cursor:${x.connecting.gmail ? 'default' : 'pointer'};opacity:${x.connecting.gmail ? '.6' : '1'};box-shadow:4px 4px 0 #141414;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #141414;">${x.connecting.gmail ? 'Saving…' : 'Save & connect →'}</div>
              ${chromePrompt('gmail', x)}
            </div>
          ` : ``}
        </div>
        ${installReveal(x)}
        ${x.obBothConnected ? `<div style="animation:oaPop .4s ease both;background:#A6E3C1;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:13px 15px;font:800 14px 'Archivo';color:#141414;">✨ Machine's plugged in — pouring the next step…</div>` : ``}
        <p style="font:600 13px 'Space Grotesk';color:#141414;opacity:.6;margin:0;">Saved right into your project — your keys, your machine, nobody else's.</p>
      </div>
    ` : ``}

    ${x.obS6 ? `
      <div style="display:flex;flex-direction:column;gap:15px;">
        <div>${eyebrow('Taste test')}${h1('Does it taste like you?')}${p('Brew a few real cups in your blend — a safe preview from sample beans. Nothing sends.')}</div>
        ${previewBlock(x)}
      </div>
    ` : ``}

    ${x.obS7 ? `
      <div style="display:flex;flex-direction:column;gap:15px;">
        <div>${eyebrow('Dry run — nothing served yet')}${h1('What would pour today')}${p("A peek at today's batch — totally safe, nothing's actually been sent.")}</div>
        <div style="background:#FBE08C;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:13px 15px;display:flex;align-items:center;gap:10px;"><span style="font-size:20px;">🧪</span><span style="font:700 14px 'Space Grotesk';color:#141414;">Dry run — drafts only, 0 served, safe to look</span></div>
        ${previewBlock(x)}
      </div>
    ` : ``}

    ${x.obS8 ? `
      <div style="display:flex;flex-direction:column;gap:15px;">
        <div>${eyebrow('Last step')}<h1 style="font:900 32px/1 'Archivo';letter-spacing:-.5px;color:#141414;margin:6px 0 0;">Set the steep & go</h1>${p('When it pours, how much, and the slow-steep ramp. Change it anytime.')}</div>
        <div style="background:#A6E3C1;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:15px;">
          <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:8px;">POUR WINDOW <span style="opacity:.55;font-weight:400;">· set by your daily schedule</span></label>
          <div style="display:flex;align-items:center;gap:10px;">
            <input type="text" value="9:00 AM" disabled title="Runs on your daily schedule — change it in the workflow cron" style="opacity:.6;cursor:not-allowed;flex:1;min-width:0;font:800 16px 'Archivo';text-align:center;color:#141414;background:#fff;border:3px solid #141414;border-radius:9px;padding:10px;outline:none;">
            <span style="font:900 18px 'Archivo';">→</span>
            <input type="text" value="5:00 PM" disabled title="Runs on your daily schedule — change it in the workflow cron" style="opacity:.6;cursor:not-allowed;flex:1;min-width:0;font:800 16px 'Archivo';text-align:center;color:#141414;background:#fff;border:3px solid #141414;border-radius:9px;padding:10px;outline:none;">
          </div>
        </div>
        <div style="background:#FBE08C;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:15px;">
          <label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:8px;">DAILY CAP</label>
          <div style="display:flex;align-items:center;gap:12px;">
            <div role="button" data-act="capDown" style="width:40px;height:40px;flex:none;background:#fff;border:3px solid #141414;border-radius:8px;font:900 24px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">−</div>
            <div style="flex:1;text-align:center;font:900 28px 'Archivo';color:#141414;">${x.dailyCap} <span style="font:600 13px 'Space Grotesk';opacity:.6;">cups / day</span></div>
            <div role="button" data-act="capUp" style="width:40px;height:40px;flex:none;background:#fff;border:3px solid #141414;border-radius:8px;font:900 24px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">+</div>
          </div>
        </div>
        <div role="button" data-act="toggleWarmup" style="cursor:pointer;background:#F6AFD4;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:15px;display:flex;align-items:center;gap:13px;">
          <div><div style="font:900 17px 'Archivo';color:#141414;">Slow steep <span style="font:600 12px 'Space Grotesk';opacity:.65;">(warm-up)</span></div><div style="font:500 13px/1.35 'Space Grotesk';color:#141414;opacity:.75;">Never rushed, never scorched — stay out of spam jail.</div></div>
          <div style="margin-left:auto;width:58px;height:32px;flex:none;border:3px solid #141414;border-radius:999px;background:${x.warmupTrack};position:relative;transition:background .2s;"><div style="position:absolute;top:1px;left:${x.warmupKnob};width:24px;height:24px;background:#141414;border-radius:50%;transition:left .2s;"></div></div>
        </div>
      </div>
    ` : ``}
  `;
}

// ── mobile app (home / guide / settings) ──
function mobileApp(x) {
  if (x.vGuide) return mobileGuide(x);
  if (x.vSettings) return mobileSettings(x);
  return mobileHome(x);
}

function mobileHome(x) {
  return `
    <div style="display:flex;flex-direction:column;gap:16px;">
      <div>
        <span style="font:700 10px 'Space Mono',monospace;letter-spacing:1.5px;text-transform:uppercase;color:#141414;opacity:.55;">Fresh pot. Served warm.</span>
        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:3px;">
          <h1 style="font:900 28px 'Archivo';letter-spacing:-.5px;color:#141414;margin:0;">Home</h1>
          ${x.sending ? `<span style="font:700 12px 'Space Mono',monospace;color:#141414;background:#A6E3C1;border:2.5px solid #141414;border-radius:999px;padding:4px 11px;box-shadow:2px 2px 0 #141414;">☕ STEEPING</span>` : `<span style="font:700 12px 'Space Mono',monospace;color:#141414;background:#FF9D7E;border:2.5px solid #141414;border-radius:999px;padding:4px 11px;box-shadow:2px 2px 0 #141414;">▪ OFF THE HEAT</span>`}
        </div>
      </div>
      <div style="display:flex;gap:9px;">
        <div style="flex:1;background:#FBE08C;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:13px 8px;text-align:center;"><div style="font:900 30px 'Archivo';color:#141414;">${x.statPoured}</div><div style="font:700 10px 'Space Mono',monospace;opacity:.7;">POURED</div></div>
        <div style="flex:1;background:#F6AFD4;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:13px 8px;text-align:center;"><div style="font:900 30px 'Archivo';color:#141414;">${x.statSteeping}</div><div style="font:700 10px 'Space Mono',monospace;opacity:.7;">STEEPING</div></div>
        <div style="flex:1;background:#A6E3C1;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:13px 8px;text-align:center;"><div style="font:900 30px 'Archivo';color:#141414;">${x.statSpilled}</div><div style="font:700 10px 'Space Mono',monospace;opacity:.7;">SPILLED</div></div>
      </div>
      <div style="background:#fff;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:14px 15px;display:flex;align-items:center;gap:14px;">
        <div style="position:relative;width:46px;height:54px;flex:none;">
          <div style="position:absolute;inset:0;background:#FBF3DE;border:3px solid #141414;border-radius:6px 6px 14px 14px;overflow:hidden;"><div style="position:absolute;left:0;right:0;bottom:0;height:29%;background:#8B5E3C;border-top:2px solid #6f4e37;"></div></div>
          <div style="position:absolute;top:7px;right:-8px;width:12px;height:18px;border:3px solid #141414;border-left:none;border-radius:0 8px 8px 0;"></div>
        </div>
        <div style="flex:1;min-width:0;">
          <div style="display:flex;justify-content:space-between;align-items:baseline;"><span style="font:800 15px 'Archivo';color:#141414;">Slow steep</span><span style="font:700 11px 'Space Mono',monospace;opacity:.6;">${x.warmupOn ? `DAY ${x.steepDay}` : 'WARM-UP OFF'}</span></div>
          <div style="font:500 12px 'Space Grotesk';opacity:.65;margin-top:3px;">${x.warmupOn ? `Never rushed, never scorched. Ramping toward ${x.dailyCap}/day.` : `Up to ${x.dailyCap}/day — no warm-up ramp.`}</div>
        </div>
      </div>
      <div style="display:flex;align-items:baseline;justify-content:space-between;margin-top:4px;"><h2 style="font:900 20px 'Archivo';color:#141414;margin:0;">The Pot</h2><span style="font:700 12px 'Space Mono',monospace;opacity:.6;">${x.leadCount} bean${x.leadCount === 1 ? '' : 's'}</span></div>
      ${x.hasLeads ? x.leads.map(l => `
        <div style="background:#fff;border:3px solid #141414;border-radius:11px;box-shadow:4px 4px 0 #141414;padding:12px 13px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div style="min-width:0;"><div style="font:800 15px 'Archivo';color:#141414;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(l.name)}</div><div style="font:600 12px 'Space Grotesk';opacity:.55;">${esc(l.city)}</div></div>
            <span style="flex:none;font:800 11px 'Space Mono',monospace;color:#141414;background:${l.color};border:2.5px solid #141414;border-radius:999px;padding:4px 10px;">${l.status}</span>
          </div>
          <div style="font:600 11px 'Space Mono',monospace;color:#141414;opacity:.55;margin-top:7px;">${esc(l.tag)}</div>
        </div>
      `).join('') : `
        <div style="background:#fff;border:3px dashed #141414;border-radius:12px;padding:20px 16px;text-align:center;">
          <div style="font:900 17px 'Archivo';color:#141414;margin-bottom:4px;">Nothing brewed yet ☕</div>
          <div style="font:500 13.5px/1.45 'Space Grotesk';color:#141414;opacity:.7;margin-bottom:14px;">Brew a taste test to see a batch — sample beans, nothing sends.</div>
          ${previewBlock(x)}
        </div>
      `}
    </div>
  `;
}

function mobileGuide(x) {
  return `
    <div style="display:flex;flex-direction:column;gap:16px;">
      <h1 style="font:900 28px 'Archivo';letter-spacing:-.5px;color:#141414;margin:0;">Guide</h1>
      <p style="font:500 15px/1.45 'Space Grotesk';color:#141414;opacity:.8;margin:0;">A two-minute read so you know exactly what's brewing under the hood.</p>
      <div style="background:#fff;border:3px solid #141414;border-radius:14px;box-shadow:5px 5px 0 #141414;overflow:hidden;">
        <div style="background:#FBE08C;border-bottom:3px solid #141414;padding:11px 15px;font:900 17px 'Archivo';color:#141414;">How the brew works</div>
        <div style="padding:15px;display:flex;flex-direction:column;gap:11px;">
          <div style="display:flex;gap:11px;"><span style="font-size:18px;flex:none;">🫘</span><span style="font:500 14px/1.45 'Space Grotesk';color:#141414;">Every morning Apify finds fresh beans that match your ideal customer.</span></div>
          <div style="display:flex;gap:11px;"><span style="font-size:18px;flex:none;">⚡</span><span style="font:500 14px/1.45 'Space Grotesk';color:#141414;">The barista writes each one a personal cup in your blend — never a blast.</span></div>
          <div style="display:flex;gap:11px;"><span style="font-size:18px;flex:none;">☕</span><span style="font:500 14px/1.45 'Space Grotesk';color:#141414;">Replies land straight in your real Gmail. You just answer the warm ones.</span></div>
        </div>
      </div>
      <div style="background:#fff;border:3px solid #141414;border-radius:14px;box-shadow:5px 5px 0 #141414;overflow:hidden;">
        <div style="background:#FF9D7E;border-bottom:3px solid #141414;padding:11px 15px;font:900 17px 'Archivo';color:#141414;">Why slow steep matters</div>
        <div style="padding:15px;"><p style="font:500 14px/1.5 'Space Grotesk';color:#141414;margin:0;">Good cold brew is never rushed — neither is good outreach. Blast 50 emails on day one and you get flagged as spam. The slow-steep ramp starts you small and builds gently, so inbox providers learn to trust you. Slow steep, never scorched.</p></div>
      </div>
      <div style="background:#fff;border:3px solid #141414;border-radius:14px;box-shadow:5px 5px 0 #141414;overflow:hidden;">
        <div style="background:#A6E3C1;border-bottom:3px solid #141414;padding:11px 15px;font:900 17px 'Archivo';color:#141414;">What actually gets replies</div>
        <div style="padding:15px;display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;gap:10px;"><span>✦</span><span style="font:500 14px/1.4 'Space Grotesk';color:#141414;">Open with one specific, true thing you noticed — never fabricated.</span></div>
          <div style="display:flex;gap:10px;"><span>✦</span><span style="font:500 14px/1.4 'Space Grotesk';color:#141414;">Keep it under 90 words. Nobody reads a wall of text.</span></div>
          <div style="display:flex;gap:10px;"><span>✦</span><span style="font:500 14px/1.4 'Space Grotesk';color:#141414;">One clear, easy ask — not three.</span></div>
          <div style="display:flex;gap:10px;"><span>✦</span><span style="font:500 14px/1.4 'Space Grotesk';color:#141414;">Sound like a human. Your blend already does. ✓</span></div>
        </div>
      </div>
    </div>
  `;
}

function mobileSettings(x) {
  const back = `<div role="button" data-act="backToSettings" style="align-self:flex-start;font:800 12px 'Archivo';background:#fff;border:3px solid #141414;border-radius:999px;padding:7px 14px;cursor:pointer;box-shadow:2px 2px 0 #141414;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">← All settings</div>`;
  // A real save button: `act` is the handler, `tag` matches x.saving for the busy state.
  const saveBtnFor = (act, tag) => `${tag && x.saveErr ? connError(x.saveErr) : ``}<div role="button" data-act="${act}" style="align-self:flex-start;margin-top:auto;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:12px 26px;font:800 15px 'Archivo';cursor:${x.saving === tag && tag ? 'default' : 'pointer'};opacity:${x.saving === tag && tag ? '.6' : '1'};box-shadow:4px 4px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #FF9D7E;">${x.saving === tag && tag ? 'Saving…' : 'Save changes'}</div>`;
  const saveBtn = saveBtnFor('backToSettings', '');
  const head = (t, sub) => `<div><h1 style="font:900 28px 'Archivo';letter-spacing:-.5px;color:#141414;margin:0 0 5px;">${t}</h1><p style="font:500 14px 'Space Grotesk';opacity:.75;margin:0;">${sub}</p></div>`;

  if (x.settingsGrid) {
    return `
      <div style="display:flex;flex-direction:column;gap:13px;">
        <h1 style="font:900 28px 'Archivo';letter-spacing:-.5px;color:#141414;margin:0;">Settings</h1>
        ${x.settings.map(row => `
          <div role="button" data-act="openSetting" data-arg="${row.key}" style="cursor:pointer;background:#fff;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:13px 15px;display:flex;align-items:center;gap:12px;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #141414;">
            <span style="width:36px;height:36px;flex:none;background:${row.color};border:3px solid #141414;border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:17px;">${row.icon}</span>
            <div style="min-width:0;flex:1;"><div style="font:800 15px 'Archivo';color:#141414;">${row.label}</div><div style="font:500 12.5px 'Space Grotesk';opacity:.6;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${row.value}</div></div>
            <span style="font:900 18px 'Archivo';opacity:.5;">›</span>
          </div>
        `).join('')}
        <div role="button" data-act="replay" style="cursor:pointer;text-align:center;background:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:12px;font:800 14px 'Archivo';color:#141414;box-shadow:4px 4px 0 #141414;margin-top:4px;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #141414;">↺ Replay the Cold Brew tour</div>
      </div>
    `;
  }
  if (x.pBrand) {
    return `<div style="display:flex;flex-direction:column;gap:14px;min-height:100%;">${back}${head('Your Blend', "How you sound — every cup tastes like this. Edit anything that's not you.")}
      <textarea id="cb-blend" data-keep="cb-blend" placeholder="How you sound — warm, plain-spoken, no jargon…" style="width:100%;flex:1;min-height:200px;resize:none;font:500 14.5px/1.55 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:12px;box-shadow:5px 5px 0 #141414;padding:14px;outline:none;box-sizing:border-box;">${esc(x.cfgBlend)}</textarea>${saveBtnFor('saveBlend', 'brand')}</div>`;
  }
  if (x.pEmail) {
    return `<div style="display:flex;flex-direction:column;gap:14px;min-height:100%;">${back}${head('The Barista', 'How your barista writes the opener — the one personal line on every email.')}
      <div><label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:8px;">OPENER LENGTH</label>
        <div style="display:flex;gap:8px;">${x.lenOptions.map(o => o.active
          ? `<div role="button" data-act="setLen" data-arg="${o.key}" style="flex:1;text-align:center;font:800 13px 'Archivo';background:#A6E3C1;color:#141414;border:3px solid #141414;border-radius:999px;padding:9px;cursor:pointer;box-shadow:3px 3px 0 #141414;">${o.label}</div>`
          : `<div role="button" data-act="setLen" data-arg="${o.key}" style="flex:1;text-align:center;font:800 13px 'Archivo';background:#fff;color:#141414;border:3px solid #141414;border-radius:999px;padding:9px;cursor:pointer;box-shadow:2px 2px 0 #141414;" data-hover="transform:translate(1px,1px);box-shadow:1px 1px 0 #141414;">${o.label}</div>`).join('')}</div>
      </div>
      <div><label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:8px;">EXTRA GUIDANCE <span style="opacity:.5;">(optional)</span></label>
        <textarea id="cb-barista" data-keep="cb-barista" placeholder="Steer the opener — e.g. 'always mention their city', 'lead with their rating'." style="width:100%;min-height:140px;resize:none;font:500 14px/1.55 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:12px;box-shadow:5px 5px 0 #141414;padding:14px;outline:none;box-sizing:border-box;">${esc(x.cfgGuidance)}</textarea>
      </div>${saveBtnFor('saveBarista', 'barista')}</div>`;
  }
  if (x.pWho) {
    return `<div style="display:flex;flex-direction:column;gap:14px;min-height:100%;">${back}${head('The Beans', 'Who we hunt for, and how many fresh beans per week.')}
      <div><label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:6px;">BUSINESS TYPE</label><input id="cb-biztype" data-keep="cb-biztype" type="text" value="${esc(x.cfgBizType)}" placeholder="med spa" style="width:100%;font:600 15px 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:4px 4px 0 #141414;padding:12px 14px;outline:none;box-sizing:border-box;"></div>
      <div><label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:6px;">CITY</label><input id="cb-city" data-keep="cb-city" type="text" value="${esc(x.cfgCity)}" placeholder="Austin, TX" style="width:100%;font:600 15px 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:4px 4px 0 #141414;padding:12px 14px;outline:none;box-sizing:border-box;"></div>
      <div><label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:6px;">DAILY CAP <span style="opacity:.5;">(emails per day)</span></label>
        <div style="display:flex;align-items:center;gap:12px;background:#fff;border:3px solid #141414;border-radius:10px;box-shadow:4px 4px 0 #141414;padding:8px 12px;">
          <div role="button" data-act="capDown" style="width:38px;height:38px;flex:none;background:#FBE08C;border:3px solid #141414;border-radius:8px;font:900 22px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">−</div>
          <div style="flex:1;text-align:center;font:900 26px 'Archivo';color:#141414;">${x.dailyCap}</div>
          <div role="button" data-act="capUp" style="width:38px;height:38px;flex:none;background:#A6E3C1;border:3px solid #141414;border-radius:8px;font:900 22px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">+</div>
        </div>
      </div>${saveBtnFor('saveBeans', 'who')}</div>`;
  }
  if (x.pSchedule) {
    return `<div style="display:flex;flex-direction:column;gap:14px;min-height:100%;">${back}${head('The Steep', 'When it pours, how much, and the master switch.')}
      <div style="background:#A6E3C1;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:14px;"><label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:8px;">POUR WINDOW <span style="opacity:.55;font-weight:400;">· set by your daily schedule</span></label>
        <div style="display:flex;align-items:center;gap:10px;"><input type="text" value="9:00 AM" disabled title="Runs on your daily schedule — change it in the workflow cron" style="opacity:.6;cursor:not-allowed;flex:1;min-width:0;font:800 15px 'Archivo';text-align:center;color:#141414;background:#fff;border:3px solid #141414;border-radius:9px;padding:10px;outline:none;"><span style="font:900 18px 'Archivo';">→</span><input type="text" value="5:00 PM" disabled title="Runs on your daily schedule — change it in the workflow cron" style="opacity:.6;cursor:not-allowed;flex:1;min-width:0;font:800 15px 'Archivo';text-align:center;color:#141414;background:#fff;border:3px solid #141414;border-radius:9px;padding:10px;outline:none;"></div>
      </div>
      <div style="background:#FBE08C;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:14px;"><label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:8px;">DAILY CAP</label>
        <div style="display:flex;align-items:center;gap:12px;"><div role="button" data-act="capDown" style="width:38px;height:38px;flex:none;background:#fff;border:3px solid #141414;border-radius:8px;font:900 22px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">−</div><div style="flex:1;text-align:center;font:900 26px 'Archivo';color:#141414;">${x.dailyCap} <span style="font:600 13px 'Space Grotesk';opacity:.6;">cups / day</span></div><div role="button" data-act="capUp" style="width:38px;height:38px;flex:none;background:#fff;border:3px solid #141414;border-radius:8px;font:900 22px 'Archivo';display:flex;align-items:center;justify-content:center;cursor:pointer;" data-hover="transform:translate(1px,1px);">+</div></div>
      </div>
      <div role="button" data-act="toggleWarmup" style="cursor:pointer;background:#F6AFD4;border:3px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;padding:14px;display:flex;align-items:center;gap:13px;">
        <div><div style="font:900 16px 'Archivo';color:#141414;">Slow steep <span style="font:600 12px 'Space Grotesk';opacity:.65;">(warm-up)</span></div><div style="font:500 12.5px/1.35 'Space Grotesk';color:#141414;opacity:.75;">Start slow & ramp gently. Never scorched.</div></div>
        <div style="margin-left:auto;width:56px;height:31px;flex:none;border:3px solid #141414;border-radius:999px;background:${x.warmupTrack};position:relative;transition:background .2s;"><div style="position:absolute;top:1px;left:${x.warmupKnob};width:23px;height:23px;background:#141414;border-radius:50%;transition:left .2s;"></div></div>
      </div>
      <div style="border-top:3px solid #f0e6c8;padding-top:14px;"><label style="font:700 12px 'Space Mono',monospace;color:#141414;display:block;margin-bottom:8px;">MASTER SWITCH</label>
        ${x.sending
          ? `<div role="button" data-act="askPause" style="width:100%;text-align:center;background:#141414;color:#FBF3DE;border:3px solid #141414;border-radius:999px;padding:14px;font:800 15px 'Archivo';cursor:pointer;box-shadow:4px 4px 0 #FF9D7E;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #FF9D7E;">❙❙ Take the pot off the heat</div>`
          : `<div role="button" data-act="togglePause" style="width:100%;text-align:center;background:#A6E3C1;color:#141414;border:3px solid #141414;border-radius:999px;padding:14px;font:800 15px 'Archivo';cursor:pointer;box-shadow:4px 4px 0 #141414;" data-hover="transform:translate(2px,2px);box-shadow:2px 2px 0 #141414;">▶ Back on the heat</div>`}
      </div>
    </div>`;
  }
  if (x.pConnections) {
    return `<div style="display:flex;flex-direction:column;gap:13px;">${back}${head('The Machine', 'The three keys — grind, brew, pour. Paste a new one to rotate it.')}
      ${machineCard('apify', x)}
      ${machineCard('anthropic', x)}
      ${machineCard('gmail', x)}
      ${installReveal(x)}
    </div>`;
  }
  if (x.pFooter) {
    return `<div style="display:flex;flex-direction:column;gap:14px;min-height:100%;">${back}${head('Unsubscribe footer', 'Added to every cup — keeps you compliant.')}
      <textarea id="cb-footer" data-keep="cb-footer" placeholder="Not a fit? Reply STOP and you won't hear from me again." style="width:100%;flex:1;min-height:130px;resize:none;font:500 14px/1.55 'Space Grotesk';color:#141414;background:#fff;border:3px solid #141414;border-radius:12px;box-shadow:5px 5px 0 #141414;padding:14px;outline:none;box-sizing:border-box;">${esc(x.cfgFooter)}</textarea>${saveBtnFor('saveFooter', 'footer')}</div>`;
  }
  return '';
}

function mobileNav(x) {
  const homeActive = !x.vGuide && !x.vSettings;
  const homeSvg = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><path d="M12 3 L21 11 H3 Z" fill="#A6E3C1" stroke="#141414" stroke-width="2" stroke-linejoin="round"/><rect x="5.5" y="11" width="13" height="9" rx="1.5" fill="#A6E3C1" stroke="#141414" stroke-width="2"/><rect x="10" y="14.5" width="4" height="5.5" fill="#141414"/></svg>`;
  const guideSvg = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><rect x="4.5" y="4" width="15" height="16" rx="2" fill="#FBE08C" stroke="#141414" stroke-width="2"/><line x1="12" y1="5" x2="12" y2="19" stroke="#141414" stroke-width="2"/><line x1="7" y1="9" x2="10" y2="9" stroke="#141414" stroke-width="1.6"/><line x1="14" y1="9" x2="17" y2="9" stroke="#141414" stroke-width="1.6"/></svg>`;
  const setSvg = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><line x1="4" y1="8" x2="20" y2="8" stroke="#141414" stroke-width="2"/><line x1="4" y1="16" x2="20" y2="16" stroke="#141414" stroke-width="2"/><circle cx="9" cy="8" r="3" fill="#CBA6E9" stroke="#141414" stroke-width="2"/><circle cx="15" cy="16" r="3" fill="#CBA6E9" stroke="#141414" stroke-width="2"/></svg>`;
  const cell = (active, act, bg, svg, last) => active
    ? `<div style="flex:1;display:flex;align-items:center;justify-content:center;padding:14px 4px;background:${bg};${last ? '' : 'border-right:3px solid #141414;'}">${svg}</div>`
    : `<div role="button" data-act="${act}" style="flex:1;display:flex;align-items:center;justify-content:center;padding:14px 4px;${last ? '' : 'border-right:3px solid #141414;'}opacity:.55;cursor:pointer;" data-hover="opacity:1;background:#FBF3DE;">${svg}</div>`;
  return `
    <div style="flex:none;border-top:3px solid #141414;background:#fff;display:flex;">
      ${cell(homeActive, 'goHome', '#FBE08C', homeSvg, false)}
      ${cell(x.vGuide, 'goGuide', '#A6E3C1', guideSvg, false)}
      ${cell(x.vSettings, 'goSettings', '#F6AFD4', setSvg, true)}
    </div>
  `;
}

// ──────────────────────────────────────────────────────────────────────────
// Render + delegated listeners (attached once).
// ──────────────────────────────────────────────────────────────────────────
function render() {
  const root = document.getElementById('app');
  // Preserve what the user has typed into Connect fields (and caret/focus) across
  // a full re-render — setState rebuilds the DOM, so without this a paste would vanish.
  const saved = {};
  root.querySelectorAll('[data-keep]').forEach((el) => {
    saved[el.getAttribute('data-keep')] = {
      v: el.value,
      focused: document.activeElement === el,
      start: el.selectionStart, end: el.selectionEnd,
    };
  });
  root.innerHTML = view(App.renderVals());
  // Every clickable control is a role=button <div>; make them keyboard-focusable
  // so the whole UI is usable without a mouse (Enter/Space handled below).
  root.querySelectorAll('[data-act]').forEach((el) => el.setAttribute('tabindex', '0'));
  Object.keys(saved).forEach((k) => {
    const el = root.querySelector(`[data-keep="${k}"]`);
    if (!el) return;
    const info = saved[k];
    // Only override the freshly-rendered value when the user actually typed
    // something. This lets config-seeded fields (blend, city…) keep their
    // server value on the boot re-render, while still preserving live edits.
    if (info.v !== '') el.value = info.v;
    if (info.focused) { el.focus(); try { el.setSelectionRange(info.start, info.end); } catch (_) {} }
  });
}

// Run the handler an element's data-act points to. data-arg is passed to
// handlers that take a key. Shared by the click + keyboard listeners below.
function dispatchAct(el) {
  if (!el) return;
  const act = el.getAttribute('data-act');
  const arg = el.getAttribute('data-arg');
  const fn = App[act];
  if (typeof fn !== 'function') return;
  if (arg !== null) fn.call(App, arg);
  else fn.call(App);
}

// click → handler.
document.addEventListener('click', (ev) => {
  dispatchAct(ev.target.closest('[data-act]'));
});

// keyboard → handler. Every [data-act] gets tabindex=0 in render(), so Enter or
// Space activates the focused control just like a real button — full keyboard use.
// Inputs/textareas aren't inside [data-act], so this never hijacks typing.
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' && ev.key !== ' ' && ev.key !== 'Spacebar') return;
  const el = ev.target.closest && ev.target.closest('[data-act]');
  if (!el) return;
  ev.preventDefault();
  dispatchAct(el);
});

// file input → upload (the hidden inputs behind the drop zones)
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el && el.matches && el.matches('input[type=file][data-upload]')) {
    App._uploadFiles(el.getAttribute('data-upload'), el.files);
    el.value = ''; // allow re-picking the same file
  }
});

// drag-and-drop onto a drop zone
document.addEventListener('dragover', (ev) => {
  const zone = ev.target.closest && ev.target.closest('[data-drop]');
  if (zone) ev.preventDefault();
});
document.addEventListener('drop', (ev) => {
  const zone = ev.target.closest && ev.target.closest('[data-drop]');
  if (!zone) return;
  ev.preventDefault();
  App._uploadFiles(zone.getAttribute('data-drop'), ev.dataTransfer && ev.dataTransfer.files);
});

// hover: append the data-hover CSS string on mouseenter, restore base on mouseleave.
// active: append the data-active CSS string on mousedown, restore on mouseup/leave.
// Both save the element's base style attribute so the appended CSS is cleanly removed.
function attachStateStyle(enterEvt, leaveEvts, attr, savedKey) {
  document.addEventListener(enterEvt, (ev) => {
    const el = ev.target && ev.target.closest ? ev.target.closest('[' + attr + ']') : null;
    if (!el) return;
    if (el.dataset[savedKey] !== undefined) return; // already applied
    el.dataset[savedKey] = el.getAttribute('style') || '';
    el.style.cssText = (el.getAttribute('style') || '') + ';' + el.getAttribute(attr);
  }, true);
  leaveEvts.forEach((leaveEvt) => {
    document.addEventListener(leaveEvt, (ev) => {
      const el = ev.target && ev.target.closest ? ev.target.closest('[' + attr + ']') : null;
      if (!el) return;
      if (el.dataset[savedKey] === undefined) return;
      el.setAttribute('style', el.dataset[savedKey]);
      delete el.dataset[savedKey];
    }, true);
  });
}

attachStateStyle('mouseover', ['mouseout'], 'data-hover', 'baseHoverStyle');
attachStateStyle('mousedown', ['mouseup', 'mouseout'], 'data-active', 'baseActiveStyle');

// Returning user? Land on the dashboard from the very first paint (no wizard flash).
try { if (localStorage.getItem('cb_onboarded') === '1') App.state.onboarded = true; } catch (_) {}

render();
App.boot(); // ask the server which keys are already saved → show them connected

// re-render when the viewport crosses the mobile/desktop breakpoint
let _cbResizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(_cbResizeTimer);
  _cbResizeTimer = setTimeout(render, 120);
});
