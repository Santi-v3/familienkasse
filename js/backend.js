/**
 * Anbindung an Supabase: Anmeldung, Familie (Haushalt), Daten, Fotos, Bon-Texterkennung.
 *
 * Nach außen gibt es eine kleine Dokument-Schnittstelle, die app.js nutzt:
 *   store.collection(name).onSnapshot(fn)   – Live-Liste
 *   store.doc('name/id').set / update / delete
 * Zwischenspeicher und Warteschlange für unterwegs stecken in store.js. Dahinter liegt eine Tabelle `docs` (siehe supabase.sql), geschützt per Row Level Security.
 * Mit ?demo in der Adresse läuft dieselbe Schnittstelle rein im Browser mit Beispieldaten.
 */
import { $, esc, store as local, today, uid as newUid } from './util.js';
import { addMonths, dateIn, monthOf } from './series.js';
import { COLLECTIONS, createStore, isOffline, withTimeout } from './store.js';
import { parseReceipt } from './receipt.js';
import { installGuide, device, isInstalled } from './install.js';

const CONFIG = window.FK_CONFIG || {};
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
  if (isOffline(e)) return 'Keine Verbindung. Bitte Internet prüfen.';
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
  return run(sb.from('households').select('*').order('created_at'));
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
   Daten: Tabelle `docs` lesen, schreiben und live verfolgen
   ========================================================================= */
/** Supabase wirft nicht, sondern liefert { error }. Hier wird daraus ein Fehler – auch nach Zeitüberschreitung. */
async function run(query, ms) {
  const { data, error, status } = await withTimeout(query, ms);
  if (error) throw Object.assign(new Error(error.message || 'Fehler'), { code: error.code, status });
  return data;
}

function remoteFor(householdId) {
  const row = (col, id, data) => ({ household_id: householdId, col, id, data, updated_at: new Date().toISOString() });
  return {
    async fetchAll() {
      const rows = [];
      const page = 1000;
      for (let from = 0; ; from += page) {
        const data = await run(sb.from('docs').select('col,id,data').eq('household_id', householdId).order('col').order('id').range(from, from + page - 1), 20000);
        rows.push(...data.map((r) => [r.col, r.id, r.data]));
        if (data.length < page) return rows;
      }
    },
    write: (col, id, doc) => run(sb.from('docs').upsert(row(col, id, doc))),
    create: (col, id, doc) => run(sb.from('docs').upsert(row(col, id, doc), { onConflict: 'household_id,col,id', ignoreDuplicates: true })),
    remove: (col, id) => run(sb.from('docs').delete().match({ household_id: householdId, col, id })),
  };
}

/** Zwischenspeicher im Browser, getrennt nach Person und Familie. */
const CACHE = 'fk-daten';
function cacheFor(key) {
  const url = `/__fk/${encodeURIComponent(key)}`;
  return {
    async read() { const r = await (await caches.open(CACHE)).match(url); return r ? r.json() : null; },
    async write(value) { await (await caches.open(CACHE)).put(url, new Response(JSON.stringify(value))); },
  };
}
const clearCache = async () => { try { await caches.delete(CACHE); } catch { /* nicht verfügbar */ } };

/** Änderungen anderer Geräte live übernehmen, dazu regelmäßiger Abgleich als Sicherheitsnetz. */
function connect(store, householdId) {
  const apply = (row, doc) => { if (row?.household_id === householdId) store.apply(row.col, row.id, doc); };
  const filter = `household_id=eq.${householdId}`;
  sb.channel(`docs-${householdId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'docs', filter }, (p) => apply(p.new, p.new.data))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'docs', filter }, (p) => apply(p.new, p.new.data))
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'docs' }, (p) => apply(p.old, null))
    .subscribe((s) => { if (s === 'SUBSCRIBED' && store.isStale(5000)) store.load(); });
  const visible = () => document.visibilityState === 'visible';
  document.addEventListener('visibilitychange', () => { if (visible() && store.isStale(15000)) store.load(); });
  addEventListener('online', () => store.load());
  setInterval(() => { if (visible()) store.load(); }, 60000);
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
/** Verschiebt die Beispieldaten so, dass sie im laufenden Monat enden – die Demo sieht dann nie veraltet aus. */
function shiftToToday(seed) {
  const now = today();
  const newest = Object.values({ ...seed.expenses, ...seed.payments }).map((x) => monthOf(x.date)).sort().pop();
  let months = 0;
  while (addMonths(newest, months) < monthOf(now)) months += 1;
  for (const col of ['expenses', 'payments']) {
    for (const [id, x] of Object.entries(seed[col])) {
      x.date = dateIn(addMonths(monthOf(x.date), months), Number(x.date.slice(8)));
      if (x.date > now) delete seed[col][id];
    }
  }
  return seed;
}
const snapshotOf = (map) => ({ docs: [...map].map(([id, d]) => ({ id, data: () => d })), metadata: { fromCache: false } });
async function demoBackend() {
  const seed = shiftToToday(await (await fetch('demo-data.json')).json());
  const maps = Object.fromEntries(COLLECTIONS.map((c) => [c, new Map(Object.entries(seed[c] || {}))]));
  const subs = Object.fromEntries(COLLECTIONS.map((c) => [c, new Set()]));
  const emit = (c) => subs[c].forEach((fn) => fn(snapshotOf(maps[c])));
  const reports = [];
  const store = {
    isFresh: () => true,
    doc(path) {
      const [c, id] = path.split('/');
      const ref = {
        id,
        async set(d) { maps[c].set(id, d); emit(c); },
        async create(d) { if (!maps[c].has(id)) await ref.set(d); },
        async update(f) { return ref.set({ ...maps[c].get(id), ...f }); },
        async delete() { maps[c].delete(id); emit(c); },
      };
      return ref;
    },
    collection(c) {
      return { doc: (id) => store.doc(`${c}/${id || newUid()}`), onSnapshot(fn) { subs[c].add(fn); setTimeout(() => fn(snapshotOf(maps[c]))); return () => subs[c].delete(fn); } };
    },
  };
  const household = { id: 'demo', name: 'Familie Beispiel', invite_code: 'DEMO2026', settings: {} };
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
    household,
    assets: { async upload(b) { const id = `demo/${newUid()}`; blobs.set(id, URL.createObjectURL(b)); return { id }; }, async delete(id) { blobs.delete(id); } },
    scan, onStatus() {}, signOut() { location.href = './'; },
    async updateHousehold(fields) { return Object.assign(household, fields); },
    async readHousehold() { return household; },
    push: null,
    feedback: {
      async send(r) { reports.unshift({ ...r, id: newUid(), status: 'open', answer: '', created_at: new Date().toISOString() }); },
      async list() { return reports; },
    },
  };
}

async function callNotify(body) {
  const { data, error } = await sb.functions.invoke('notify', { body });
  if (error) throw error;
  return data;
}

/* =========================================================================
   Start
   ========================================================================= */
/** Hinweis mit „Erneut versuchen“; kehrt erst nach dem Antippen zurück. */
const retryScreen = (title, text) => new Promise((resolve) => {
  showGate(`<div class="section" style="text-align:center"><h2>${esc(title)}</h2><p class="lead">${esc(text)}</p>
    <button class="btn primary wide" data-retry>Erneut versuchen</button></div>`);
  gate.onclick = (e) => { if (e.target.closest('[data-retry]')) { gate.onclick = null; resolve(); } };
});
/** Lädt die Seite nach einer verlorenen Anmeldung neu, aber nie zweimal kurz hintereinander. */
async function restart() {
  const before = Number(sessionStorage.getItem('fk-restart') || 0);
  sessionStorage.setItem('fk-restart', Date.now());
  if (Date.now() - before < 60000) await retryScreen('Bitte neu anmelden', 'Deine Anmeldung ist abgelaufen. Deine Daten sind sicher gespeichert.');
  location.reload();
}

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
  let started = false;
  let leaving = false;
  sb.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') recovery = true;
    if (event === 'SIGNED_OUT' && started && !leaving) restart();
  });

  // Letzte erfolgreiche Anmeldung auf diesem Gerät: damit startet die App auch ohne Internet
  const last = JSON.parse(local.get('fk-last') || 'null');
  let session = null;
  let failure = null;
  try {
    const { data, error } = await withTimeout(sb.auth.getSession());
    session = data.session; failure = error;
  } catch (e) { failure = e; }
  await new Promise((r) => { setTimeout(r); });
  if (recovery && session) await newPasswordFlow();
  if (/access_token|type=signup/.test(location.hash)) history.replaceState(null, '', location.pathname);

  let user = session?.user;
  let household = null;
  if (!user && last && failure && isOffline(failure)) ({ user, household } = last); // Funkloch ist kein Grund zum Abmelden
  while (!household) {
    user ??= (await loginFlow()).user;
    try {
      const households = await loadHouseholds();
      if (!households.length) { await householdFlow(); continue; }
      household = households.find((h) => h.id === local.get('fk-hh')) || households[0];
    } catch (e) {
      if (isOffline(e) && last?.user.id === user.id) household = last.household;
      else if (isOffline(e)) await retryScreen('Keine Verbindung', 'Die App erreicht die Datenbank gerade nicht. Prüfe dein Internet und versuche es noch einmal.');
      else { // Anmeldung ungültig, z. B. Konto gelöscht: sauber neu anmelden statt im Kreis
        console.error(e);
        await sb.auth.signOut({ scope: 'local' }).catch(() => {});
        user = null;
      }
    }
  }
  local.set('fk-hh', household.id);
  const remember = (h) => local.set('fk-last', JSON.stringify({ user: { id: user.id, email: user.email }, household: h }));
  remember(household);
  hideGate();
  try { navigator.storage?.persist?.(); } catch { /* nicht überall verfügbar */ }

  let freshFn = () => {};
  let errorFn = console.error;
  const store = createStore({
    remote: remoteFor(household.id), cache: cacheFor(`${user.id}/${household.id}`), newId: newUid,
    onStatus: (t) => statusFn(t), onError: (e) => errorFn(e), onFresh: () => freshFn(),
  });
  await store.start();
  connect(store, household.id);
  started = true;
  const leave = async () => { leaving = true; local.set('fk-last', 'null'); await clearCache(); };
  return {
    store, uid: user.id, email: user.email, household,
    assets: createPhotoStore(household.id),
    scan,
    onStatus(fn) { statusFn = fn; store.load(); },
    onFresh(fn) { freshFn = fn; },
    onError(fn) { errorFn = fn; },
    async signOut() {
      await leave();
      await sb.auth.signOut({ scope: 'local' }).catch(() => {});
      location.reload();
    },
    /** @param {{ name?: string, settings?: object }} fields */
    async updateHousehold(fields) {
      const { data, error } = await sb.from('households').update(fields).eq('id', household.id).select('*').single();
      if (error) throw error;
      remember(data);
      return data;
    },
    async readHousehold() {
      const h = (await loadHouseholds()).find((x) => x.id === household.id) || null;
      if (h) remember(h);
      return h;
    },
    async changePassword(password) { const { error } = await sb.auth.updateUser({ password }); if (error) throw new Error(friendly(error)); },
    async deleteAccount() { const { error } = await sb.rpc('delete_account'); if (error) throw error; await this.signOut(); },
    feedback: {
      send: (r) => run(sb.from('feedback').insert({ household_id: household.id, kind: r.kind, message: r.message, details: r.details })),
      list: () => run(sb.from('feedback').select('id,kind,message,status,answer,created_at').eq('user_id', user.id).neq('kind', 'crash').order('created_at', { ascending: false }).limit(50)),
    },
    push: {
      async publicKey() { return (await callNotify({ action: 'key' })).publicKey; },
      send: (kind, messages) => callNotify({ household_id: household.id, kind, messages, contact: location.origin + location.pathname }),
      async save({ endpoint, keys }, prefs) {
        const { error } = await sb.rpc('save_push', { p_household: household.id, p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_prefs: prefs });
        if (error) throw error;
      },
      async remove(endpoint) { const { error } = await sb.from('push_subscriptions').delete().eq('endpoint', endpoint); if (error) throw error; },
    },
  };
}
