/**
 * Anbindung an Supabase: Anmeldung, Familie (Haushalt), Daten, Fotos, Bon-Texterkennung.
 *
 * Nach außen gibt es eine kleine Dokument-Schnittstelle, die app.js nutzt:
 *   store.collection(name).onSnapshot(fn)   – Live-Liste
 *   store.doc('name/id').set / update / delete
 * Dahinter liegt eine Tabelle `docs` (siehe supabase.sql), geschützt per Row Level Security.
 * Mit ?demo in der Adresse läuft dieselbe Schnittstelle rein im Browser mit Beispieldaten.
 */
import { $, esc, store as local, uid as newUid } from './util.js';
import { parseReceipt } from './receipt.js';
import { installGuide, device, isInstalled } from './install.js';

const CONFIG = window.FK_CONFIG || {};
const COLLECTIONS = ['members', 'groups', 'expenses', 'payments'];
const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';

let sb = null;
let statusFn = () => {};

/* =========================================================================
   Anmeldebildschirm
   ========================================================================= */
const gate = $('#gate');
function showGate(html) {
  gate.innerHTML = `<div class="gate-inner">
    <img class="app-icon" src="icons/icon-192.png" alt="">
    <h1>Familienkasse</h1>
    ${html}</div>`;
  gate.hidden = false;
  gate.scrollTop = 0;
  document.body.classList.add('locked');
}
function hideGate() { gate.hidden = true; gate.innerHTML = ''; }
function message(text, ok = false) { const m = $('.gate-msg', gate); if (m) { m.textContent = text || ''; m.className = `gate-msg ${ok ? 'ok' : 'bad'}`; } }
const busy = (form, on) => form.querySelectorAll('button,input').forEach((el) => { el.disabled = on; });

function friendly(e) {
  const m = String(e?.message || e || '');
  if (/invalid login/i.test(m)) return 'E-Mail oder Passwort stimmt nicht.';
  if (/already registered|already exists/i.test(m)) return 'Mit dieser E-Mail gibt es schon ein Konto. Bitte anmelden.';
  if (/email not confirmed/i.test(m)) return 'Bitte zuerst die E-Mail bestätigen.';
  if (/password/i.test(m) && /(6|8|short|weak|least)/i.test(m)) return 'Das Passwort ist zu kurz – bitte mindestens 8 Zeichen.';
  if (/rate limit|too many/i.test(m)) return 'Zu viele Versuche. Bitte ein paar Minuten warten.';
  if (/fetch|network/i.test(m)) return 'Keine Verbindung. Bitte Internet prüfen.';
  if (/invite|code/i.test(m)) return 'Dieser Einladungscode stimmt nicht.';
  return m || 'Etwas ist schiefgelaufen.';
}

const installHint = () => (device() !== 'other' && !isInstalled()
  ? `<div class="section"><div class="section-head"><h2>Tipp: erst als App installieren</h2></div><div class="list">${installGuide()}</div></div>` : '');

const FORMS = {
  login: () => `<p class="lead">Melde dich an, um eure gemeinsame Kasse zu sehen.</p>
    ${installHint()}
    <form class="section" data-form="login">
      <div class="list">
        <label class="cell field"><span>E-Mail</span><input type="email" id="gEmail" autocomplete="username" inputmode="email" placeholder="name@beispiel.de" required></label>
        <label class="cell field"><span>Passwort</span><input type="password" id="gPw" autocomplete="current-password" placeholder="Pflichtfeld" required></label>
      </div>
      <p class="gate-msg" role="alert"></p>
      <button class="btn primary wide" style="margin-top:10px">Anmelden</button>
    </form>
    <div class="gate-links"><button data-g="signup">Neu hier? Konto erstellen</button><button data-g="forgot">Passwort vergessen?</button><a href="?demo">Ohne Konto ausprobieren (Demo)</a></div>`,
  signup: () => `<p class="lead">Jedes Familienmitglied legt ein eigenes Konto an und tritt dann mit dem Einladungscode bei.</p>
    ${installHint()}
    <form class="section" data-form="signup">
      <div class="list">
        <label class="cell field"><span>E-Mail</span><input type="email" id="gEmail" autocomplete="username" inputmode="email" placeholder="name@beispiel.de" required></label>
        <label class="cell field"><span>Passwort</span><input type="password" id="gPw" autocomplete="new-password" minlength="8" placeholder="mind. 8 Zeichen" required></label>
      </div>
      <p class="section-foot">Tipp: Das iPhone schlägt ein sicheres Passwort vor und merkt es sich – später reicht Face ID.</p>
      <p class="gate-msg" role="alert"></p>
      <button class="btn primary wide" style="margin-top:10px">Konto erstellen</button>
    </form>
    <div class="gate-links"><button data-g="login">Ich habe schon ein Konto</button></div>`,
  forgot: () => `<p class="lead">Wir schicken dir einen Link zum Zurücksetzen.</p>
    <form class="section" data-form="forgot">
      <div class="list"><label class="cell field"><span>E-Mail</span><input type="email" id="gEmail" autocomplete="username" required></label></div>
      <p class="section-foot">Kommt keine E-Mail an? Leg einfach ein neues Konto an und tritt mit dem Einladungscode wieder bei – alle Ausgaben bleiben erhalten.</p>
      <p class="gate-msg" role="alert"></p>
      <button class="btn primary wide" style="margin-top:10px">Link senden</button>
    </form>
    <div class="gate-links"><button data-g="login">Zurück zur Anmeldung</button></div>`,
};

function loginFlow(start = 'login') {
  return new Promise((resolve) => {
    const draw = (name) => showGate(FORMS[name]());
    draw(start);
    gate.onclick = (e) => { const b = e.target.closest('button[data-g]'); if (b) draw(b.dataset.g); };
    gate.onsubmit = async (e) => {
      e.preventDefault();
      const form = e.target;
      const email = $('#gEmail', gate).value.trim();
      const password = $('#gPw', gate)?.value || '';
      busy(form, true); message('');
      try {
        if (form.dataset.form === 'login') {
          const { data, error } = await sb.auth.signInWithPassword({ email, password });
          if (error) throw error;
          finish(data.session);
        } else if (form.dataset.form === 'signup') {
          const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
          if (error) throw error;
          if (data.session) finish(data.session);
          else { draw('login'); $('#gEmail', gate).value = email; message('Fast geschafft: Bitte die E-Mail bestätigen und dann hier anmelden.', true); }
        } else {
          const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
          if (error) throw error;
          message('Falls es das Konto gibt, ist die E-Mail unterwegs.', true);
        }
      } catch (err) { message(friendly(err)); } finally { if (form.isConnected) busy(form, false); }
    };
    function finish(session) { gate.onclick = gate.onsubmit = null; resolve(session); }
  });
}

function newPasswordFlow() {
  return new Promise((resolve) => {
    showGate(`<p class="lead">Wähle ein neues Passwort.</p>
      <form class="section"><div class="list"><label class="cell field"><span>Passwort</span><input type="password" id="gPw" autocomplete="new-password" minlength="8" required></label></div>
      <p class="gate-msg" role="alert"></p><button class="btn primary wide" style="margin-top:10px">Speichern</button></form>`);
    gate.onsubmit = async (e) => {
      e.preventDefault(); busy(e.target, true);
      const { error } = await sb.auth.updateUser({ password: $('#gPw', gate).value });
      busy(e.target, false);
      if (error) { message(friendly(error)); return; }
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
  return new Promise((resolve) => {
    showGate(`<p class="lead">Fast fertig! Tritt der Kasse deiner Familie bei – oder leg eine neue an.</p>
      <form class="section" data-form="join">
        <div class="section-head"><h2>Einladungscode</h2></div>
        <div class="list"><label class="cell"><input class="title-input code-input" id="gCode" autocomplete="off" autocapitalize="characters" placeholder="Code eingeben" aria-label="Einladungscode"></label></div>
        <p class="section-foot">Den Code bekommst du von dem, der die Familienkasse angelegt hat.</p>
        <button class="btn primary wide" style="margin-top:12px">Beitreten</button>
      </form>
      <form class="section" data-form="create">
        <div class="section-head"><h2>Oder neu anfangen</h2></div>
        <div class="list"><label class="cell field"><span>Name</span><input id="gName" value="Familie" autocomplete="off"></label></div>
        <button class="btn wide" style="margin-top:12px">Neue Familienkasse anlegen</button>
      </form>
      <p class="gate-msg" role="alert"></p>
      <div class="gate-links"><button data-g="out">Abmelden</button></div>`);
    gate.onclick = (e) => { if (e.target.closest('[data-g="out"]')) sb.auth.signOut().then(() => location.reload()); };
    gate.onsubmit = async (e) => {
      e.preventDefault();
      const form = e.target;
      busy(form, true); message('');
      try {
        const call = form.dataset.form === 'join'
          ? sb.rpc('join_household', { p_code: $('#gCode', gate).value.trim() })
          : sb.rpc('create_household', { p_name: $('#gName', gate).value.trim() || 'Familie' });
        const { data, error } = await call;
        if (error) throw error;
        gate.onclick = gate.onsubmit = null;
        resolve(data);
      } catch (err) { message(friendly(err)); } finally { if (form.isConnected) busy(form, false); }
    };
  });
}

/* =========================================================================
   Live-Datenspeicher über Supabase
   ========================================================================= */
function snapshotOf(map, ready) {
  const meta = { fromCache: !ready, hasPendingWrites: false };
  return { docs: [...map].map(([id, d]) => ({ id, exists: true, data: () => d, metadata: meta })), metadata: meta };
}

function createStore(householdId) {
  const maps = Object.fromEntries(COLLECTIONS.map((c) => [c, new Map()]));
  const subs = Object.fromEntries(COLLECTIONS.map((c) => [c, new Set()]));
  let ready = false;
  const emit = (c) => subs[c].forEach((fn) => fn(snapshotOf(maps[c], ready)));

  let loading = null;
  let lastLoad = 0;
  function load() {
    if (loading) return loading;
    loading = (async () => {
      const rows = [];
      const page = 1000;
      for (let from = 0; ; from += page) {
        const { data, error } = await sb.from('docs').select('col,id,data').eq('household_id', householdId)
          .order('col').order('id').range(from, from + page - 1);
        if (error) throw error;
        rows.push(...data);
        if (data.length < page) break;
      }
      COLLECTIONS.forEach((c) => maps[c].clear());
      for (const r of rows) maps[r.col]?.set(r.id, r.data);
      ready = true; lastLoad = Date.now(); statusFn('');
      COLLECTIONS.forEach(emit);
    })().catch((e) => {
      console.error(e);
      statusFn(ready ? 'Keine Verbindung – Daten sind evtl. nicht aktuell.' : 'Daten können gerade nicht geladen werden. Bitte Internet prüfen.');
    }).finally(() => { loading = null; });
    return loading;
  }

  // Änderungen anderer Geräte live übernehmen
  const apply = (row, removed) => {
    if (!row || row.household_id !== householdId || !maps[row.col]) return;
    if (removed) maps[row.col].delete(row.id); else maps[row.col].set(row.id, row.data);
    emit(row.col);
  };
  sb.channel(`docs-${householdId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'docs', filter: `household_id=eq.${householdId}` }, (p) => apply(p.new))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'docs', filter: `household_id=eq.${householdId}` }, (p) => apply(p.new))
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'docs' }, (p) => apply(p.old, true))
    .subscribe((s) => { if (s === 'SUBSCRIBED' && ready) load(); });
  // Sicherheitsnetz: beim Zurückkehren in die App und jede Minute abgleichen
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - lastLoad > 15000) load(); });
  addEventListener('online', () => load());
  setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);

  const store = {
    start: load,
    doc(path) {
      const [c, id] = path.split('/');
      if (!maps[c] || !id) throw new TypeError(`Ungültiger Pfad: ${path}`);
      const ref = {
        id,
        async set(doc) {
          const before = maps[c].get(id);
          maps[c].set(id, doc); emit(c); // sofort anzeigen, bei Fehler zurücknehmen
          const { error } = await sb.from('docs').upsert({ household_id: householdId, col: c, id, data: doc, updated_at: new Date().toISOString() });
          if (error) { before ? maps[c].set(id, before) : maps[c].delete(id); emit(c); throw error; }
        },
        async update(fields) {
          const cur = maps[c].get(id);
          if (!cur) throw new Error('Eintrag nicht gefunden');
          return ref.set({ ...cur, ...fields });
        },
        async delete() {
          const before = maps[c].get(id);
          maps[c].delete(id); emit(c);
          const { error } = await sb.from('docs').delete().match({ household_id: householdId, col: c, id });
          if (error) { if (before) maps[c].set(id, before); emit(c); throw error; }
        },
      };
      return ref;
    },
    collection(c) {
      return {
        doc: (id) => store.doc(`${c}/${id || newUid()}`),
        onSnapshot(fn) { subs[c].add(fn); if (ready) fn(snapshotOf(maps[c], ready)); return () => subs[c].delete(fn); },
      };
    },
  };
  return store;
}

/* =========================================================================
   Fotos: privater Speicher je Familie, Anzeige über zeitlich begrenzte Links
   ========================================================================= */
function createPhotoStore(householdId) {
  const bucket = () => sb.storage.from('photos');
  const links = new Map();
  const wanted = new Set();
  let timer = 0;
  async function fetchLinks() {
    timer = 0;
    const paths = [...wanted]; wanted.clear();
    if (!paths.length) return;
    const { data, error } = await bucket().createSignedUrls(paths, 6 * 3600);
    if (error) { console.error(error); return; }
    const until = Date.now() + 5 * 3600 * 1000;
    for (const d of data || []) if (d.signedUrl) links.set(d.path, { url: d.signedUrl, until });
    fill();
  }
  function fill() {
    for (const img of document.querySelectorAll('img[data-photo]')) {
      const link = links.get(img.dataset.photo);
      if (link && link.until > Date.now()) { if (img.getAttribute('src') !== link.url) img.src = link.url; } else wanted.add(img.dataset.photo);
    }
    if (wanted.size && !timer) timer = setTimeout(fetchLinks, 20);
  }
  new MutationObserver(fill).observe(document.body, { childList: true, subtree: true });
  return {
    async upload(blob) {
      const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `${householdId}/${newUid()}.${ext}`;
      const { error } = await bucket().upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false, cacheControl: '31536000' });
      if (error) throw error;
      return { id: path };
    },
    async delete(id) { const { error } = await bucket().remove([id]); if (error) throw error; },
  };
}

/* =========================================================================
   Bon-Scan: Texterkennung (Tesseract.js) läuft auf dem Gerät
   ========================================================================= */
let worker = null;
let onProgress = null;
const loadScript = (src) => new Promise((resolve, reject) => {
  if (window.Tesseract) { resolve(); return; }
  const s = document.createElement('script');
  s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Texterkennung konnte nicht geladen werden'));
  document.head.append(s);
});
function getWorker() {
  worker ??= (async () => {
    await loadScript(TESSERACT);
    return window.Tesseract.createWorker('deu', 1, { logger: (m) => { if (m.status === 'recognizing text') onProgress?.(m.progress); } });
  })().catch((e) => { worker = null; throw e; });
  return worker;
}
async function highContrast(blob) {
  // Graustufen + mehr Kontrast hilft bei blassen Thermobons
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext('2d');
    ctx.filter = 'grayscale(1) contrast(1.6) brightness(1.05)';
    ctx.drawImage(bmp, 0, 0);
    return await new Promise((r) => c.toBlob((b) => r(b || blob), 'image/png'));
  } catch { return blob; }
}
async function scan(blob, progress) {
  const w = await getWorker();
  onProgress = progress;
  try { const { data } = await w.recognize(await highContrast(blob)); return parseReceipt(data.text || ''); } finally { onProgress = null; }
}

/* =========================================================================
   Demo-Modus: Beispieldaten nur im Browser, nichts wird gespeichert
   ========================================================================= */
async function demoBackend() {
  const seed = await (await fetch('demo-data.json')).json();
  const maps = Object.fromEntries(COLLECTIONS.map((c) => [c, new Map(Object.entries(seed[c] || {}))]));
  const subs = Object.fromEntries(COLLECTIONS.map((c) => [c, new Set()]));
  const emit = (c) => subs[c].forEach((fn) => fn(snapshotOf(maps[c], true)));
  const store = {
    doc(path) {
      const [c, id] = path.split('/');
      const ref = {
        id,
        async set(d) { maps[c].set(id, d); emit(c); },
        async update(f) { return ref.set({ ...maps[c].get(id), ...f }); },
        async delete() { maps[c].delete(id); emit(c); },
      };
      return ref;
    },
    collection(c) {
      return { doc: (id) => store.doc(`${c}/${id || newUid()}`), onSnapshot(fn) { subs[c].add(fn); setTimeout(() => fn(snapshotOf(maps[c], true))); return () => subs[c].delete(fn); } };
    },
  };
  const blobs = new Map();
  new MutationObserver(() => {
    for (const img of document.querySelectorAll('img[data-photo]')) { const u = blobs.get(img.dataset.photo); if (u && img.getAttribute('src') !== u) img.src = u; }
  }).observe(document.body, { childList: true, subtree: true });
  const bar = document.createElement('div');
  bar.className = 'demo-bar';
  bar.innerHTML = '<b>Demo</b> mit Beispieldaten – nichts wird gespeichert. <a href="./">Zur Anmeldung</a>';
  document.querySelector('.page').prepend(bar);
  return {
    store, uid: 'demo-user', email: 'demo@beispiel.de',
    household: { id: 'demo', name: 'Familie Beispiel', invite_code: 'DEMO2026' },
    assets: { async upload(b) { const id = `demo/${newUid()}`; blobs.set(id, URL.createObjectURL(b)); return { id }; }, async delete(id) { blobs.delete(id); } },
    scan, onStatus() {}, signOut() { location.href = './'; },
    async renameHousehold(name) { return { id: 'demo', name, invite_code: 'DEMO2026' }; },
  };
}

/* =========================================================================
   Start
   ========================================================================= */
function setupScreen(text) {
  showGate(`<p class="lead">${esc(text)}</p>
    <div class="section"><div class="list"><div class="cell"><span class="cell-main"><span class="cell-title wrap">Trage in <b>config.js</b> die Projekt-URL und den öffentlichen Schlüssel deines Supabase-Projekts ein (Anleitung in der README) und lade die Seite neu.</span></span></div></div></div>
    <div class="gate-links"><a href="?demo">Demo mit Beispieldaten ansehen</a></div>`);
}

export async function init() {
  if (/[?&]demo\b/.test(location.search)) return demoBackend();
  const configured = CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY && !/DEIN/i.test(CONFIG.SUPABASE_URL + CONFIG.SUPABASE_ANON_KEY);
  if (!configured) { setupScreen('Die App ist noch nicht mit einer Datenbank verbunden.'); return new Promise(() => {}); }
  if (!window.supabase?.createClient) { setupScreen('Die Verbindung zur Datenbank konnte nicht geladen werden. Bitte Internet prüfen und neu laden.'); return new Promise(() => {}); }

  sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  let recovery = /type=recovery/.test(location.hash);
  sb.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') recovery = true;
    if (event === 'SIGNED_OUT') location.reload();
  });
  let { data: { session } } = await sb.auth.getSession();
  await new Promise((r) => setTimeout(r));
  if (recovery && session) await newPasswordFlow();
  if (/access_token|type=signup/.test(location.hash)) history.replaceState(null, '', location.pathname);
  if (!session) session = await loginFlow();

  let households = await loadHouseholds();
  if (!households.length) { await householdFlow(); households = await loadHouseholds(); }
  const household = households.find((h) => h.id === local.get('fk-hh')) || households[0];
  local.set('fk-hh', household.id);
  hideGate();
  try { navigator.storage?.persist?.(); } catch { /* nicht überall verfügbar */ }

  const store = createStore(household.id);
  await store.start();
  return {
    store, uid: session.user.id, email: session.user.email, household,
    assets: createPhotoStore(household.id),
    scan,
    onStatus(fn) { statusFn = fn; },
    async signOut() { await sb.auth.signOut(); },
    async renameHousehold(name) {
      const { data, error } = await sb.from('households').update({ name }).eq('id', household.id).select('id,name,invite_code').single();
      if (error) throw error;
      return Object.assign(household, data);
    },
  };
}
