/**
 * Anbindung an Supabase: Start, Gruppen, Daten, Fotos, Bon-Texterkennung (Anmeldebildschirme: gate.js).
 *
 * Nach außen gibt es eine kleine Dokument-Schnittstelle, die app.js nutzt:
 *   store.collection(name).onSnapshot(fn)   – Live-Liste
 *   store.doc('name/id').set / update / delete
 * Zwischenspeicher und Warteschlange für unterwegs stecken in store.js. Dahinter liegt eine Tabelle `docs` (siehe supabase.sql), geschützt per Row Level Security.
 * Mit ?demo in der Adresse läuft dieselbe Schnittstelle rein im Browser mit Beispieldaten.
 */
import { store as local, today, uid as newUid } from './util.js';
import { addMonths, dateIn, monthOf } from './series.js';
import { COLLECTIONS, createStore, isOffline, withTimeout } from './store.js';
import { parseReceipt } from './receipt.js';
import {
  run, friendly, hideGate, loginFlow, newPasswordFlow, nameFlow, inviteFlow, groupFlow, claimFlow, installFlow, retryScreen, setupScreen, inviteLink, readInvite,
} from './gate.js';

const CONFIG = window.FK_CONFIG || {};
const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';

let sb = null;
let statusFn = () => {};

/* =========================================================================
   Daten: Tabelle `docs` lesen, schreiben und live verfolgen
   ========================================================================= */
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

/** Zwischenspeicher im Browser, getrennt nach Person und Gruppe. */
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
   Fotos: privater Speicher je Gruppe, Anzeige über zeitlich begrenzte Links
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
  const household = { id: 'demo', name: 'Familie Beispiel', created_by: 'demo-user', settings: {} };
  const group = Object.fromEntries(['open', 'create', 'join', 'leave', 'delete', 'renewLink'].map((k) => [k, null]));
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
    household, groups: [household], group,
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
/** Lädt die Seite nach einer verlorenen Anmeldung neu, aber nie zweimal kurz hintereinander. */
async function restart() {
  const before = Number(sessionStorage.getItem('fk-restart') || 0);
  sessionStorage.setItem('fk-restart', Date.now());
  if (Date.now() - before < 60000) await retryScreen('Bitte neu anmelden', 'Deine Anmeldung ist abgelaufen. Deine Daten sind sicher gespeichert.');
  location.reload();
}

const INVITE = 'fk-einladung';
const loadHouseholds = () => run(sb.from('households').select('*').order('created_at'));

/** Name des Kontos: aus dem Konto, sonst aus einer bestehenden Gruppe, sonst einmal fragen. */
async function ownName(user) {
  if (user.user_metadata?.name) return user.user_metadata.name;
  const [mine] = await run(sb.from('docs').select('data').eq('col', 'members').eq('data->>userId', user.id).limit(1));
  const name = mine?.data.name || await nameFlow(sb);
  user.user_metadata = { ...user.user_metadata, name };
  return name;
}
/** Stellt sicher, dass das Konto in der Gruppe genau eine Person ist (Beitritte von früher). */
async function linkAccount(user, household) {
  const mine = await run(sb.from('docs').select('id').eq('household_id', household.id).eq('col', 'members').eq('data->>userId', user.id).limit(1));
  if (mine.length) return;
  const p_member = await ownName(user);
  const { people } = await run(sb.rpc('preview_group', { p_code: household.invite_code }));
  const p_claim = people.length ? await claimFlow(household.name, people) : '';
  await run(sb.rpc('ensure_me', { p_household: household.id, p_member, p_claim }));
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
  if (recovery && session) await newPasswordFlow(sb);
  if (/access_token|type=signup/.test(location.hash)) history.replaceState(null, '', location.pathname);

  // Einladung merken, bis sie angenommen oder abgelehnt ist, auch über Anmeldung und Neuladen hinweg
  if (/einladung=/.test(location.hash)) {
    local.set(INVITE, readInvite(location.hash));
    history.replaceState(null, '', location.pathname);
  }

  let user = session?.user;
  let household = null;
  let groups = [];
  let joined = false;
  if (!user && last && failure && isOffline(failure)) { ({ user, household } = last); groups = last.groups || [household]; } // Funkloch ist kein Grund zum Abmelden
  while (!household) {
    const invite = local.get(INVITE) || '';
    user ??= (await loginFlow(sb, Boolean(invite))).user;
    try {
      if (invite) {
        const result = await inviteFlow(sb, { name: await ownName(user), code: invite });
        local.set(INVITE, '');
        if (result) { local.set('fk-hh', result.id); joined ||= result.joined; }
      }
      groups = await loadHouseholds();
      if (!groups.length) {
        const result = await groupFlow(sb, { name: await ownName(user) });
        if (result.code) local.set(INVITE, result.code); else local.set('fk-hh', result.id);
        continue;
      }
      const found = groups.find((h) => h.id === local.get('fk-hh')) || groups[0];
      if (last?.linked !== `${user.id}/${found.id}`) await linkAccount(user, found);
      household = found;
    } catch (e) {
      if (isOffline(e) && last?.user.id === user.id) { household = last.household; groups = last.groups || [household]; }
      else if (isOffline(e)) await retryScreen('Keine Verbindung', 'Die App erreicht die Datenbank gerade nicht. Prüfe dein Internet und versuche es noch einmal.');
      else if ([401, 403].includes(e.status) || /jwt/i.test(e.message)) { // Anmeldung ungültig, z. B. Konto gelöscht: sauber neu anmelden statt im Kreis
        console.error(e);
        await sb.auth.signOut({ scope: 'local' }).catch(() => {});
        user = null;
      } else { console.error(e); await retryScreen('Das hat nicht geklappt', friendly(e)); }
    }
  }
  if (joined) await installFlow();
  local.set('fk-hh', household.id);
  const remember = (h) => {
    groups = groups.map((g) => (g.id === h.id ? h : g));
    local.set('fk-last', JSON.stringify({ user: { id: user.id, email: user.email }, household: h, groups, linked: `${user.id}/${h.id}` }));
  };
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
  /** Andere Gruppe öffnen: neu starten, so bleiben die Daten der Gruppen sauber getrennt. */
  const open = (id) => { leaving = true; local.set('fk-hh', id); location.reload(); };
  return {
    store, uid: user.id, email: user.email, household, groups,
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
      groups = await loadHouseholds();
      const h = groups.find((x) => x.id === household.id);
      if (!h) { open(''); return household; } // aus der Gruppe entfernt oder Gruppe gelöscht
      remember(h);
      this.groups = groups;
      return h;
    },
    group: {
      open,
      async create(name) { open(await run(sb.rpc('create_group', { p_name: name, p_member: await ownName(user) }))); },
      /** @returns {boolean} false, wenn im Text kein Einladungslink steckt */
      join(text) {
        const code = readInvite(text);
        if (code) { local.set(INVITE, code); location.reload(); }
        return Boolean(code);
      },
      /** @param {string} [userId]  fremdes Konto entfernen; ohne Angabe selbst verlassen */
      async leave(userId) {
        await run(sb.rpc('leave_group', { p_household: household.id, p_user: userId || null }));
        if (!userId) open('');
      },
      async delete() { await run(sb.rpc('delete_group', { p_household: household.id })); open(''); },
      renewLink: () => run(sb.rpc('reset_code', { p_household: household.id })),
    },
    inviteLink: (h) => inviteLink(h.invite_code),
    /** Eigener Name, gilt in allen Gruppen. */
    async setName(name) {
      await run(sb.rpc('set_profile', { p_household: null, p_fields: { name } }));
      await run(sb.auth.updateUser({ data: { name } }));
      user.user_metadata = { ...user.user_metadata, name };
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
