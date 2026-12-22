/* Familienkasse – Anbindung an Supabase (Login, Familie, Daten, Fotos) und Bon-Texterkennung.
   Stellt window.FKBackend.init() bereit; app.js nutzt nur diese Schnittstelle. */
(function () {
  'use strict';
  const C = window.FK_CONFIG || {};
  const COLS = ['members', 'groups', 'expenses', 'payments'];
  const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
  const ls = { get(k) { try { return localStorage.getItem(k) } catch { return null } }, set(k, v) { try { localStorage.setItem(k, v) } catch { } } };
  let sb = null;
  let statusFn = () => { };

  /* ---------- Anleitung: App auf den Home-Bildschirm legen ---------- */
  const SHARE_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
  const ADD_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
  const MENU_IC = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
  const APP_IC = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="8" width="28" height="20" rx="5" fill="#0d7680"/><path d="M6 8l14-5 3 5" fill="none" stroke="#990f3d" stroke-width="3" stroke-linejoin="round"/><circle cx="23" cy="18" r="3" fill="#ffe3dc"/></svg>';
  const device = () => {
    const ua = navigator.userAgent;
    if (/iPhone|iPod/.test(ua)) return 'iphone';
    if (/iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ipad';
    if (/Android/.test(ua)) return 'android';
    return 'other';
  };
  const isStandalone = () => !!(navigator.standalone || matchMedia('(display-mode: standalone)').matches);
  function installGuide(kind = device()) {
    const steps = kind === 'android' ? [
      [MENU_IC, 'Oben rechts auf <b>⋮</b> (Menü) tippen.'],
      [ADD_IC, '<b>„App installieren“</b> oder <b>„Zum Startbildschirm hinzufügen“</b> wählen.'],
      [APP_IC, 'Bestätigen und die Familienkasse ab jetzt über das neue Symbol öffnen.']
    ] : [
      [SHARE_IC, `In Safari auf <b>Teilen</b> tippen – ${kind === 'ipad' ? 'oben rechts neben der Adresse' : 'unten in der Mitte (bzw. hinter <b>···</b>)'}.`],
      [ADD_IC, 'Nach unten wischen und <b>„Zum Home-Bildschirm“</b> wählen.'],
      [APP_IC, '<b>„Als Web-App öffnen“</b> anlassen und auf <b>„Hinzufügen“</b> tippen.'],
      ['<b class="gnum">✓</b>', 'Ab jetzt die Familienkasse über das neue Symbol öffnen und dort anmelden. Sie läuft dann im Vollbild und du bleibst angemeldet.']
    ];
    return `<ol class="guide">${steps.map(([ic, t]) => `<li><span class="gic">${ic}</span><span>${t}</span></li>`).join('')}</ol>`;
  }
  const installText = (url, kind = 'iphone') => kind === 'android'
    ? `1. Link in Chrome öffnen: ${url}\n2. Oben rechts auf ⋮ tippen → „App installieren“\n3. Über das neue Symbol öffnen`
    : `1. Link in Safari öffnen: ${url}\n2. Auf „Teilen“ tippen → „Zum Home-Bildschirm“ → „Hinzufügen“\n3. Über das neue Symbol öffnen`;
  window.FKInstall = { guide: installGuide, text: installText, device, isStandalone };

  /* ---------- Anmeldebildschirm ---------- */
  const gate = document.getElementById('gate');
  function showGate(html) { gate.innerHTML = `<div class="gate-card"><div class="gate-logo">${document.querySelector('.logo').outerHTML}<b>Familienkasse</b></div>${html}</div>`; gate.hidden = false; document.body.classList.add('gated'); }
  function hideGate() { gate.hidden = true; gate.innerHTML = ''; document.body.classList.remove('gated'); }
  function msg(text, ok) { const m = gate.querySelector('.gmsg'); if (m) { m.textContent = text || ''; m.className = 'gmsg msg ' + (ok ? 'ok' : 'bad'); } }
  function busy(form, on) { form.querySelectorAll('button').forEach(b => b.disabled = on); }
  const authErr = e => {
    const m = String(e?.message || e || '');
    if (/invalid login/i.test(m)) return 'E-Mail oder Passwort stimmt nicht.';
    if (/already registered|already exists/i.test(m)) return 'Für diese E-Mail gibt es schon ein Konto – bitte anmelden.';
    if (/email not confirmed/i.test(m)) return 'Bitte bestätige zuerst deine E-Mail (Link im Postfach).';
    if (/password.*(6|short|weak)/i.test(m)) return 'Das Passwort ist zu kurz oder zu einfach (mindestens 8 Zeichen).';
    if (/rate limit|too many/i.test(m)) return 'Zu viele Versuche – bitte ein paar Minuten warten.';
    if (/fetch|network/i.test(m)) return 'Keine Verbindung zum Server. Bitte Internet prüfen.';
    if (/invite|code/i.test(m)) return 'Dieser Einladungscode ist ungültig.';
    return m || 'Etwas ist schiefgelaufen.';
  };

  function loginFlow(mode = 'login') {
    return new Promise(resolve => {
      const forms = {
        login: `<h2>Anmelden</h2><form data-g="login"><label>E-Mail<input id="gEmail" type="email" autocomplete="email" required></label><label>Passwort<input id="gPw" type="password" autocomplete="current-password" required></label><p class="gmsg msg"></p><button class="pri wide">Anmelden</button></form>
          <p class="gnav"><button class="ghost" data-g="signup">Neu hier? Konto erstellen</button><button class="ghost" data-g="forgot">Passwort vergessen</button></p>
          <p class="gnav"><a class="btn wide" href="?demo">Demo mit Beispieldaten ansehen</a></p>`,
        signup: `<h2>Konto erstellen</h2><p class="muted">Jedes Familienmitglied legt ein eigenes Konto an und tritt danach mit dem Einladungscode eurer Familie bei.</p><form data-g="signup"><label>E-Mail<input id="gEmail" type="email" autocomplete="email" required></label><label>Passwort (mind. 8 Zeichen)<input id="gPw" type="password" autocomplete="new-password" minlength="8" required></label><p class="gmsg msg"></p><button class="pri wide">Konto erstellen</button></form>
          <p class="gnav"><button class="ghost" data-g="login">Ich habe schon ein Konto</button></p>`,
        forgot: `<h2>Passwort vergessen</h2><p class="muted">Du bekommst eine E-Mail mit einem Link zum Zurücksetzen. Kommt keine an, leg einfach ein neues Konto an und tritt mit dem Einladungscode eurer Familie wieder bei – alle Ausgaben bleiben erhalten.</p><form data-g="forgot"><label>E-Mail<input id="gEmail" type="email" autocomplete="email" required></label><p class="gmsg msg"></p><button class="pri wide">Link senden</button></form>
          <p class="gnav"><button class="ghost" data-g="login">Zurück zur Anmeldung</button></p>`
      };
      const dev = device(), mobile = dev !== 'other';
      const tip = mobile && !isStandalone() ? `<details class="iostip" open><summary>Erst als App auf den Home-Bildschirm legen</summary>${installGuide(dev)}</details>` : '';
      const draw = m => { showGate(m === 'forgot' ? forms[m] : forms[m].replace('</h2>', '</h2>' + tip)); setTimeout(() => { if (!mobile) gate.querySelector('input')?.focus(); }, 50); };
      draw(mode);
      gate.onclick = e => { const b = e.target.closest('button[data-g]'); if (b) draw(b.dataset.g); };
      gate.onsubmit = async e => {
        e.preventDefault();
        const f = e.target, kind = f.dataset.g, email = gate.querySelector('#gEmail').value.trim(), pw = gate.querySelector('#gPw')?.value || '';
        busy(f, true); msg('');
        try {
          if (kind === 'login') {
            const { data, error } = await sb.auth.signInWithPassword({ email, password: pw });
            if (error) throw error;
            gate.onclick = gate.onsubmit = null; resolve(data.session);
          } else if (kind === 'signup') {
            const { data, error } = await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: location.origin + location.pathname } });
            if (error) throw error;
            if (data.session) { gate.onclick = gate.onsubmit = null; resolve(data.session); }
            else { draw('login'); gate.querySelector('#gEmail').value = email; msg('Fast geschafft: Bestätige deine E-Mail über den Link im Postfach und melde dich dann hier an.', true); }
          } else if (kind === 'forgot') {
            const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
            if (error) throw error;
            msg('E-Mail ist unterwegs. Bitte auch im Spam-Ordner schauen.', true);
          }
        } catch (err) { msg(authErr(err)); }
        finally { busy(f, false); }
      };
    });
  }

  function newPasswordFlow() {
    return new Promise(resolve => {
      showGate(`<h2>Neues Passwort</h2><form><label>Neues Passwort (mind. 8 Zeichen)<input id="gPw" type="password" autocomplete="new-password" minlength="8" required></label><p class="gmsg msg"></p><button class="pri wide">Speichern</button></form>`);
      gate.onsubmit = async e => {
        e.preventDefault(); busy(e.target, true);
        const { error } = await sb.auth.updateUser({ password: gate.querySelector('#gPw').value });
        busy(e.target, false);
        if (error) return msg(authErr(error));
        history.replaceState(null, '', location.pathname);
        gate.onsubmit = null; resolve();
      };
    });
  }

  async function loadHouseholds() {
    const { data, error } = await sb.from('households').select('id,name,invite_code,created_at').order('created_at');
    if (error) throw error;
    return data || [];
  }
  function householdFlow() {
    return new Promise(resolve => {
      showGate(`<h2>Eure Familie</h2>
        <form data-g="join"><h3>Einladungscode bekommen?</h3><label>Einladungscode<input id="gCode" autocomplete="off" autocapitalize="characters" placeholder="z. B. 7F3K9QX2"></label><button class="pri wide">Familie beitreten</button></form>
        <div class="gor"><span>oder</span></div>
        <form data-g="create"><h3>Als Erste/r starten</h3><label>Name der Familie<input id="gName" value="Familie" autocomplete="off"></label><button class="wide">Neue Familienkasse anlegen</button></form>
        <p class="gmsg msg"></p><p class="gnav"><button class="ghost" data-g="out">Abmelden</button></p>`);
      gate.onclick = e => { if (e.target.closest('[data-g="out"]')) sb.auth.signOut().then(() => location.reload()); };
      gate.onsubmit = async e => {
        e.preventDefault(); const f = e.target; busy(f, true); msg('');
        try {
          const rpc = f.dataset.g === 'join'
            ? sb.rpc('join_household', { p_code: gate.querySelector('#gCode').value.trim() })
            : sb.rpc('create_household', { p_name: gate.querySelector('#gName').value.trim() || 'Familie' });
          const { data, error } = await rpc;
          if (error) throw error;
          gate.onclick = gate.onsubmit = null; resolve(data);
        } catch (err) { msg(authErr(err)); }
        finally { busy(f, false); }
      };
    });
  }

  /* ---------- Datenspeicher (Dokumente je Familie, live) ---------- */
  function createStore(hid) {
    const maps = Object.fromEntries(COLS.map(c => [c, new Map()]));
    const subs = {}; let ready = false;
    const snap = c => ({
      docs: [...maps[c]].map(([id, d]) => ({ id, exists: true, data: () => d, metadata: { fromCache: !ready } })),
      metadata: { fromCache: !ready, hasPendingWrites: false }
    });
    const emit = c => (subs[c] || []).forEach(f => { try { f(snap(c)) } catch (e) { console.error(e) } });
    let loading = null, lastLoad = 0;
    async function load() {
      if (loading) return loading;
      loading = (async () => {
        const rows = []; const page = 1000;
        for (let from = 0; ; from += page) {
          const { data, error } = await sb.from('docs').select('col,id,data').eq('household_id', hid).order('col').order('id').range(from, from + page - 1);
          if (error) throw error;
          rows.push(...data); if (data.length < page) break;
        }
        COLS.forEach(c => maps[c].clear());
        rows.forEach(r => maps[r.col]?.set(r.id, r.data));
        ready = true; lastLoad = Date.now(); statusFn('');
        COLS.forEach(emit);
      })().catch(e => { console.error(e); statusFn(ready ? 'Keine Verbindung – angezeigte Daten sind evtl. nicht aktuell.' : 'Daten können gerade nicht geladen werden. Bitte Internet prüfen.'); })
        .finally(() => { loading = null; });
      return loading;
    }
    const apply = (row, del) => {
      if (!row || row.household_id !== hid || !maps[row.col]) return;
      if (del) maps[row.col].delete(row.id); else maps[row.col].set(row.id, row.data);
      emit(row.col);
    };
    sb.channel('docs-' + hid)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'docs', filter: 'household_id=eq.' + hid }, p => apply(p.new))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'docs', filter: 'household_id=eq.' + hid }, p => apply(p.new))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'docs' }, p => apply(p.old, true))
      .subscribe(st => { if (st === 'SUBSCRIBED' && ready) load(); });
    // Sicherheitsnetz, falls Live-Updates ausfallen: beim Zurückkehren und jede Minute neu laden
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - lastLoad > 15000) load(); });
    addEventListener('online', () => load());
    setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);

    const store = {
      start: load,
      doc(path) {
        const [c, id] = path.split('/');
        if (!maps[c] || !id) throw new TypeError('Ungültiger Pfad ' + path);
        const ref = {
          id,
          async set(d) {
            const prev = maps[c].get(id); maps[c].set(id, d); emit(c);
            const { error } = await sb.from('docs').upsert({ household_id: hid, col: c, id, data: d, updated_at: new Date().toISOString() });
            if (error) { prev ? maps[c].set(id, prev) : maps[c].delete(id); emit(c); throw error; }
          },
          async update(p) {
            const cur = maps[c].get(id); if (!cur) throw new Error('Eintrag nicht gefunden');
            return ref.set({ ...cur, ...p });
          },
          async delete() {
            const prev = maps[c].get(id); maps[c].delete(id); emit(c);
            const { error } = await sb.from('docs').delete().match({ household_id: hid, col: c, id });
            if (error) { if (prev) maps[c].set(id, prev); emit(c); throw error; }
          }
        };
        return ref;
      },
      collection(c) {
        return {
          doc: id => store.doc(c + '/' + (id || uuid())),
          onSnapshot(next) { (subs[c] ??= []).push(next); if (ready) next(snap(c)); return () => { subs[c] = subs[c].filter(f => f !== next); }; }
        };
      }
    };
    return store;
  }

  /* ---------- Demo-Modus: Beispieldaten nur im Browser, nichts wird gespeichert ---------- */
  async function demoBackend() {
    const res = await fetch('demo-data.json'); const seed = await res.json();
    const maps = Object.fromEntries(COLS.map(c => [c, new Map(Object.entries(seed[c] || {}))]));
    const subs = {};
    const snap = c => ({ docs: [...maps[c]].map(([id, d]) => ({ id, exists: true, data: () => d, metadata: { fromCache: false } })), metadata: { fromCache: false } });
    const emit = c => (subs[c] || []).forEach(f => f(snap(c)));
    const store = {
      doc(path) {
        const [c, id] = path.split('/');
        const ref = { id, async set(d) { maps[c].set(id, d); emit(c); }, async update(p) { return ref.set({ ...maps[c].get(id), ...p }); }, async delete() { maps[c].delete(id); emit(c); } };
        return ref;
      },
      collection(c) { return { doc: id => store.doc(c + '/' + (id || uuid())), onSnapshot(next) { (subs[c] ??= []).push(next); setTimeout(() => next(snap(c)), 0); return () => { }; } }; }
    };
    const blobs = new Map();
    const assets = { async upload(b) { const id = 'demo/' + uuid(); blobs.set(id, URL.createObjectURL(b)); return { id }; }, async delete(id) { blobs.delete(id); } };
    new MutationObserver(() => document.querySelectorAll('img[data-ph]').forEach(i => { const u = blobs.get(i.dataset.ph); if (u && i.getAttribute('src') !== u) i.src = u; })).observe(document.body, { childList: true, subtree: true });
    const bar = document.createElement('div'); bar.className = 'demo-bar';
    bar.innerHTML = 'Demo – nichts wird gespeichert · <a href="./">Anmelden</a>';
    document.body.prepend(bar);
    return {
      store, uid: 'demo-user', email: 'demo@beispiel.de', household: { id: 'demo', name: 'Familie Beispiel', invite_code: 'DEMO2026' },
      assets, scan, onStatus() { }, async signOut() { location.href = './'; }, async renameHousehold(name) { return { id: 'demo', name, invite_code: 'DEMO2026' }; }
    };
  }

  /* ---------- Fotos (privater Speicher je Familie) ---------- */
  function createAssets(hid) {
    const bucket = () => sb.storage.from('photos');
    const urls = new Map(); const pend = new Set(); let t = 0;
    async function flush() {
      t = 0; const ps = [...pend]; pend.clear(); if (!ps.length) return;
      const { data, error } = await bucket().createSignedUrls(ps, 3600 * 6);
      if (error) { console.error(error); return; }
      const until = Date.now() + 3600 * 5 * 1000;
      (data || []).forEach(d => { if (d.signedUrl) urls.set(d.path, { u: d.signedUrl, until }); });
      fill();
    }
    function fill(root = document) {
      root.querySelectorAll('img[data-ph]').forEach(img => {
        const p = img.dataset.ph, c = urls.get(p);
        if (c && c.until > Date.now()) { if (img.getAttribute('src') !== c.u) img.src = c.u; }
        else pend.add(p);
      });
      if (pend.size && !t) t = setTimeout(flush, 20);
    }
    new MutationObserver(() => fill()).observe(document.body, { childList: true, subtree: true });
    return {
      async upload(blob) {
        const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
        const path = `${hid}/${uuid()}.${ext}`;
        const { error } = await bucket().upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false, cacheControl: '31536000' });
        if (error) throw error;
        return { id: path };
      },
      async delete(id) { const { error } = await bucket().remove([id]); if (error) throw error; }
    };
  }

  /* ---------- Bon-Scan: Texterkennung im Browser (kostenlos) ---------- */
  let workerP = null;
  function loadScript(src) { return new Promise((res, rej) => { if (window.Tesseract) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Texterkennung konnte nicht geladen werden')); document.head.append(s); }); }
  let progressCb = null;
  async function getWorker() {
    if (!workerP) workerP = (async () => {
      await loadScript(TESSERACT);
      return window.Tesseract.createWorker('deu', 1, { logger: m => { if (m.status === 'recognizing text' && progressCb) progressCb(m.progress); } });
    })().catch(e => { workerP = null; throw e; });
    return workerP;
  }
  async function prep(blob) {
    // Graustufen + mehr Kontrast hilft bei blassen Thermobons
    try {
      const bmp = await createImageBitmap(blob); const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
      const x = c.getContext('2d'); x.filter = 'grayscale(1) contrast(1.6) brightness(1.05)'; x.drawImage(bmp, 0, 0);
      return await new Promise(r => c.toBlob(b => r(b || blob), 'image/png'));
    } catch { return blob; }
  }
  async function scan(blob, onProgress) {
    const w = await getWorker();
    progressCb = onProgress;
    try { const { data } = await w.recognize(await prep(blob)); return parseReceipt(data.text || ''); }
    finally { progressCb = null; }
  }

  const CHAINS = [
    [/\brewe\b/i, 'REWE', 'lebensmittel'], [/edeka/i, 'EDEKA', 'lebensmittel'], [/\blidl\b/i, 'Lidl', 'lebensmittel'], [/\baldi\b/i, 'ALDI', 'lebensmittel'],
    [/\bnetto\b(?!\s*\d)/i, 'Netto', 'lebensmittel'], [/\bpenny\b/i, 'PENNY', 'lebensmittel'], [/kaufland/i, 'Kaufland', 'lebensmittel'], [/\bglobus\b/i, 'Globus', 'lebensmittel'],
    [/\bnorma\b/i, 'NORMA', 'lebensmittel'], [/tegut/i, 'tegut', 'lebensmittel'], [/\bdenns?\b|alnatura/i, 'Bio-Markt', 'lebensmittel'], [/b[äa]ckerei|backhaus/i, 'Bäckerei', 'lebensmittel'],
    [/\bdm[- ]?drogerie|\bdm\b/i, 'dm', 'lebensmittel'], [/rossmann/i, 'Rossmann', 'lebensmittel'], [/m[üu]ller/i, 'Müller', 'lebensmittel'],
    [/\baral\b/i, 'Aral', 'mobilitaet'], [/\bshell\b/i, 'Shell', 'mobilitaet'], [/\besso\b/i, 'Esso', 'mobilitaet'], [/\bjet\b/i, 'JET', 'mobilitaet'], [/tankstelle|diesel|super e10|benzin/i, 'Tankstelle', 'mobilitaet'],
    [/deutsche bahn|\bdb fernverkehr/i, 'Deutsche Bahn', 'mobilitaet'],
    [/ikea/i, 'IKEA', 'haushalt'], [/\bobi\b/i, 'OBI', 'haushalt'], [/bauhaus/i, 'BAUHAUS', 'haushalt'], [/hornbach/i, 'Hornbach', 'haushalt'], [/toom/i, 'toom', 'haushalt'], [/action/i, 'Action', 'haushalt'],
    [/media ?markt/i, 'MediaMarkt', 'haushalt'], [/saturn/i, 'Saturn', 'haushalt'], [/tedi\b/i, 'TEDi', 'haushalt'],
    [/apotheke/i, 'Apotheke', 'gesundheit'],
    [/mc ?donald/i, "McDonald's", 'restaurant'], [/burger king/i, 'Burger King', 'restaurant'], [/restaurant|pizzeria|ristorante|gastst[äa]tte|caf[eé]\b|imbiss|trinkgeld/i, '', 'restaurant'],
    [/kino|cinema|cinemaxx|uci\b/i, 'Kino', 'freizeit'], [/thalia|hugendubel|buchhandlung/i, 'Buchhandlung', 'freizeit'],
    [/smyths|toys|spielwaren/i, 'Spielwaren', 'kinder'], [/h ?& ?m\b|c ?& ?a\b|primark|deichmann|kik\b/i, '', 'kinder']
  ];
  const PRICE = /(-?\d{1,4}(?:\.\d{3})*,\d{2}|-?\d{1,4}\.\d{2})(?:\s*(?:€|eur|euro))?\s*(?:[*]?\s*[a-c0-9]{0,2})?\s*$/i;
  const toCents = s => { s = s.replace(/\s/g, ''); s = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s; const n = Number(s); return isFinite(n) ? Math.round(n * 100) : NaN; };
  function parseReceipt(text) {
    const lines = text.split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(l => l.length > 1);
    const out = { haendler: '', datum: null, summe: 0, kategorie: 'sonstiges', positionen: [], hinweis: '' };
    // Händler
    for (const [re, name, cat] of CHAINS) { if (re.test(text)) { out.haendler = name; out.kategorie = cat; break; } }
    if (!out.haendler) {
      const cand = lines.slice(0, 6).find(l => /[a-zäöü]{3}/i.test(l) && (l.match(/\d/g) || []).length < 4 && !/(stra(ss|ß)e|str\.|tel|www|http|@|bon|kasse|filiale|ust|steuer)/i.test(l));
      if (cand) out.haendler = cand.replace(/[^\p{L}\p{N}&.' -]/gu, '').trim().slice(0, 60);
    }
    // Datum
    const dm = text.match(/\b(\d{1,2})[.\/-](\d{1,2})[.\/-](20\d{2}|\d{2})\b/);
    if (dm) {
      let [, d, m, y] = dm; y = y.length === 2 ? '20' + y : y;
      const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dt = new Date(+y, +m - 1, +d);
      if (dt.getMonth() === +m - 1 && dt.getDate() === +d) out.datum = iso;
    }
    // Gesamtbetrag
    const SKIP = /(gegeben|r[üu]ckgeld|zur[üu]ck|mwst|ust|netto(?!\s*markt)|steuer|brutto\s*\d|pfandr[üu]ck|punkte|payback|ersparnis|gespart|rabatt\s*gesamt)/i;
    const totalKeys = [/zu\s*zahlen|zahlbetrag|endbetrag|endsumme/i, /\bsumme\b|\bsumme\s*eur|gesamtbetrag|gesamt\b|\btotal\b/i, /\b(ec|giro|karte|kartenzahlung|girocard|visa|mastercard|maestro|bar)\b/i];
    let totalIdx = -1;
    for (const key of totalKeys) {
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i]; if (!key.test(l) || /gegeben|r[üu]ckgeld/i.test(l)) continue;
        let m = l.match(PRICE), j = i;
        if (!m && lines[i + 1]) { m = lines[i + 1].match(PRICE); j = i + 1; }
        if (m) { const c = toCents(m[1]); if (c > 0) { out.summe = c / 100; totalIdx = j; break; } }
      }
      if (totalIdx >= 0) break;
    }
    // Positionen (Zeilen mit Preis vor der Summe)
    const end = totalIdx >= 0 ? totalIdx : lines.length;
    for (let i = 0; i < end && out.positionen.length < 60; i++) {
      const l = lines[i]; const m = l.match(PRICE); if (!m) continue;
      if (SKIP.test(l) || totalKeys.some(k => k.test(l))) continue;
      let name = l.slice(0, m.index).replace(/\s+\d+([.,]\d+)?\s*(x|stk|st\.?)\s*$/i, '').replace(/[|_*#~=]+/g, ' ').trim();
      if (!/[a-zäöüß]{2}/i.test(name)) continue;
      const price = toCents(m[1]); if (!isFinite(price) || Math.abs(price) > 500000) continue;
      out.positionen.push({ name: name.slice(0, 80), preis: price / 100 });
    }
    if (!out.summe && out.positionen.length) out.summe = out.positionen.reduce((s, p) => s + Math.round(p.preis * 100), 0) / 100;
    if (out.kategorie === 'sonstiges' && out.positionen.length >= 4) out.kategorie = 'lebensmittel';
    if (/\bbar\b/i.test(text) && !/barcode/i.test(text)) out.hinweis = 'Bar bezahlt';
    else if (/(girocard|ec[- ]?karte|kartenzahlung|visa|mastercard|maestro|kontaktlos)/i.test(text)) out.hinweis = 'Mit Karte bezahlt';
    if (!out.summe) return { fehler: 'kein Betrag' };
    return out;
  }

  /* ---------- Start ---------- */
  function setupScreen(text) {
    showGate(`<h2>Fast fertig</h2><p>${esc(text)}</p><p class="muted">Trage in <b>config.js</b> die Projekt-URL und den „anon public“-Schlüssel deines Supabase-Projekts ein (siehe Anleitung in README.md) und lade die Seite neu.</p><p class="gnav"><a class="btn wide" href="?demo">Demo mit Beispieldaten ansehen</a></p>`);
  }
  async function init() {
    if (/[?&]demo\b/.test(location.search)) return demoBackend();
    if (!C.SUPABASE_URL || /DEIN|xxxx/i.test(C.SUPABASE_URL) || !C.SUPABASE_ANON_KEY || /DEIN|xxxx/i.test(C.SUPABASE_ANON_KEY)) { setupScreen('Die App ist noch nicht mit eurer Datenbank verbunden.'); return new Promise(() => { }); }
    if (!window.supabase?.createClient) { setupScreen('Die Datenbank-Bibliothek konnte nicht geladen werden. Bitte Internetverbindung prüfen und neu laden.'); return new Promise(() => { }); }
    sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    let recovery = /type=recovery/.test(location.hash);
    sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') recovery = true; if (ev === 'SIGNED_OUT') location.reload(); });
    let { data: { session } } = await sb.auth.getSession();
    await new Promise(r => setTimeout(r, 0));
    if (recovery && session) await newPasswordFlow();
    if (/access_token|type=signup/.test(location.hash)) history.replaceState(null, '', location.pathname);
    if (!session) session = await loginFlow();

    let list = await loadHouseholds();
    if (!list.length) { await householdFlow(); list = await loadHouseholds(); }
    const want = ls.get('fk-hh');
    const hh = list.find(h => h.id === want) || list[0];
    ls.set('fk-hh', hh.id);
    hideGate();
    // Browser bitten, Login und Daten nicht beim Aufräumen zu löschen
    try { navigator.storage?.persist?.(); } catch { }

    const store = createStore(hh.id);
    await store.start();
    return {
      store, uid: session.user.id, email: session.user.email, household: hh,
      assets: createAssets(hh.id), scan,
      onStatus(fn) { statusFn = fn; },
      async signOut() { await sb.auth.signOut(); },
      async renameHousehold(name) {
        const { data, error } = await sb.from('households').update({ name }).eq('id', hh.id).select('id,name,invite_code').single();
        if (error) throw error; Object.assign(hh, data); return hh;
      }
    };
  }
  window.FKBackend = { init, _parseReceipt: parseReceipt };
})();
