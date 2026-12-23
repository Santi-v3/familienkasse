/**
 * Anbindung an Supabase: Start, Gruppen, Daten, Fotos, Bon-Texterkennung (Anmeldebildschirme: gate.js).
 *
 * Nach außen gibt es eine kleine Dokument-Schnittstelle, die app.js nutzt:
 *   store.collection(name).onSnapshot(fn)   – Live-Liste
 *   store.doc('name/id').set / update / delete
 * Zwischenspeicher und Warteschlange für unterwegs stecken in store.js. Dahinter liegt eine Tabelle `docs` (siehe supabase.sql), geschützt per Row Level Security.
 */
import { store as local, uid as newUid } from './util.js';
import { createStore, isOffline, withTimeout } from './store.js';
import { bestReading, parseReceipt } from './receipt.js';
import { clean, contrast, readable } from './scanimage.js';
import {
  run, friendly, hideGate, loginFlow, newPasswordFlow, nameFlow, inviteFlow, claimFlow, installFlow, retryScreen, noticeScreen, setupScreen, inviteLink, readInvite, resetLink, readReset,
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

/**
 * Ohne Gruppe besteht der Datenbestand nur aus dem eigenen Profil. So laufen Profil und
 * Einstellungen genauso wie in einer Gruppe; Einträge gibt es keine.
 */
const soloRemote = (user, profile) => ({
  fetchAll: async () => [['members', 'ich', { ...profile(), userId: user.id, order: 0, archived: false }]],
  write: async () => { throw new Error('keine Gruppe'); }, create: async () => {}, remove: async () => {},
});

/** Zwischenspeicher im Browser, getrennt nach Person und Gruppe. */
const CACHE = 'fk-daten';
function cacheFor(key) {
  const url = `/__fk/${encodeURIComponent(key)}`;
  return {
    async read() { const r = await (await caches.open(CACHE)).match(url); return r ? r.json() : null; },
    async write(value) { await (await caches.open(CACHE)).put(url, new Response(JSON.stringify(value))); },
    async clear() { try { await (await caches.open(CACHE)).delete(url); } catch { /* nicht verfügbar */ } },
  };
}
const clearCache = async () => { try { await caches.delete(CACHE); } catch { /* nicht verfügbar */ } };

/** Änderungen anderer Geräte live übernehmen, dazu regelmäßiger Abgleich als Sicherheitsnetz. */
function connect(store, householdId) {
  const apply = (row, doc) => { if (row?.household_id === householdId) store.apply(row.col, row.id, doc); };
  const filter = `household_id=eq.${householdId}`;
  let live = false;
  const channel = sb.channel(`docs-${householdId}`)
    .on('broadcast', { event: 'geloescht' }, () => store.load())
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'docs', filter }, (p) => apply(p.new, p.new.data))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'docs', filter }, (p) => apply(p.new, p.new.data))
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'docs' }, (p) => apply(p.old, null))
    .subscribe((s) => { live = s === 'SUBSCRIBED'; if (live && store.isStale(5000)) store.load(); });
  const visible = () => document.visibilityState === 'visible';
  document.addEventListener('visibilitychange', () => { if (visible() && store.isStale(15000)) store.load(); });
  addEventListener('online', () => store.load());
  // Solange die Live-Verbindung steht, reicht ein seltener Abgleich; das spart Datenvolumen
  setInterval(() => { if (visible() && (store.pendingCount || store.isStale(live ? 290000 : 50000))) store.load(); }, 60000);
  return channel;
}

/* =========================================================================
   Fotos: privater Speicher, je Gruppe ein Ordner und je Konto einer fürs Profilfoto.
   Anzeige über zeitlich begrenzte Links
   ========================================================================= */
function createPhotoStore(folder, own) {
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
    for (const path of paths) links.set(path, { url: '', until: Date.now() + 60000 }); // fehlt ein Foto, nicht pausenlos weiterfragen
    for (const d of data || []) if (d.signedUrl) links.set(d.path, { url: d.signedUrl, until: Date.now() + 5 * 3600 * 1000 });
    fill();
  }
  function fill() {
    for (const img of document.querySelectorAll('img[data-photo]')) {
      const link = links.get(img.dataset.photo);
      if (link && link.until > Date.now()) { if (link.url && img.getAttribute('src') !== link.url) img.src = link.url; } else wanted.add(img.dataset.photo);
    }
    if (wanted.size && !timer) timer = setTimeout(fetchLinks, 20);
  }
  new MutationObserver(fill).observe(document.body, { childList: true, subtree: true });
  return {
    /** @param {boolean} [profile]  Profilfoto: gehört zum Konto und bleibt, wenn die Gruppe gelöscht wird */
    async upload(blob, profile) {
      const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `${profile ? own : folder}/${newUid()}.${ext}`;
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
/**
 * Liest einen Kassenbon direkt auf dem Gerät. Ein guter Bon braucht einen Versuch. Ist die Summe nicht sicher,
 * folgen ein gereinigtes Bild und, wenn gar nichts zu lesen ist, gedrehte Bilder.
 * @param {(part: number, attempt: number) => void} progress
 */
export async function scan(blob, progress) {
  const w = await getWorker();
  const readings = [];
  const read = async (prepare, turn) => {
    const attempt = readings.length;
    onProgress = (p) => progress?.(p, attempt);
    const { data } = await w.recognize(await readable(blob, prepare, turn));
    const r = parseReceipt(data.text || '');
    // Aus Buchstabensalat zusammengezählte Beträge sind schlimmer als keine
    readings.push(r.stand === 'geschaetzt' && data.confidence < 50 ? { fehler: 'kein Betrag' } : r);
    return readings.at(-1);
  };
  try {
    for (const [prepare, turn] of [[contrast, 0], [clean, 0], [clean, 1], [clean, 3], [clean, 2]]) {
      if (turn && readings.some((r) => !r.fehler)) break;
      if ((await read(prepare, turn)).stand === 'sicher') break;
    }
    return bestReading(readings);
  } finally { onProgress = null; }
}

async function call(name, body) {
  const { data, error } = await sb.functions.invoke(name, { body });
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
const NOTICE = 'fk-hinweis'; // Meldung, die nach dem Neuladen erscheint
const loadHouseholds = () => run(sb.from('households').select('*').order('created_at'));

/** Name, Foto und Farbe gehören zum Konto, nicht zu einer Gruppe. Fehlt der Name, wird einmal danach gefragt. */
async function loadProfile(user) {
  const [saved] = await run(sb.from('profiles').select('name,photo,color').eq('user_id', user.id).limit(1));
  if (saved?.name) return saved;
  const name = user.user_metadata?.name || await nameFlow(sb);
  await run(sb.rpc('set_profile', { p_household: null, p_fields: { name } }));
  return { photo: '', color: '', ...saved, name };
}
/** Stellt sicher, dass das Konto in der Gruppe genau eine Person ist (Beitritte von früher). */
async function linkAccount(user, household, name) {
  const mine = await run(sb.from('docs').select('id').eq('household_id', household.id).eq('col', 'members').eq('data->>userId', user.id).limit(1));
  if (mine.length) return;
  const { people } = await run(sb.rpc('preview_group', { p_code: household.invite_code }));
  const p_claim = people.length ? await claimFlow(household.name, people) : '';
  await run(sb.rpc('ensure_me', { p_household: household.id, p_member: name, p_claim }));
}

export async function init() {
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
  const reset = readReset(location.hash);
  if (reset && await newPasswordFlow(sb, reset)) ({ data: { session } } = await sb.auth.getSession()); // jetzt mit diesem Konto angemeldet
  else if (recovery && session) await newPasswordFlow(sb);
  else if (/error_code=otp_expired/.test(location.hash)) await noticeScreen('Link abgelaufen', 'Dieser Link gilt nicht mehr. Bitte lass dir einen neuen schicken.');
  if (/access_token|type=signup|error_code/.test(location.hash)) history.replaceState(null, '', location.pathname);

  // Einladung merken, auch über Anmeldung und Neuladen hinweg. Sobald das Konto feststeht, merkt sie sich auch die Datenbank.
  if (/einladung=/.test(location.hash)) {
    local.set(INVITE, readInvite(location.hash));
    history.replaceState(null, '', location.pathname);
  }

  let user = session?.user;
  let household = null;
  let groups = [];
  let profile = null;
  let joined = false;
  let settled = false;
  /** Ohne Internet mit dem weitermachen, was dieses Gerät zuletzt wusste. */
  const resume = () => { household = last.household; groups = last.groups || [household].filter(Boolean); profile = last.profile || { name: '', photo: '', color: '' }; settled = true; };
  if (!user && last && failure && isOffline(failure)) { user = last.user; resume(); } // Funkloch ist kein Grund zum Abmelden
  while (!settled) {
    const invite = local.get(INVITE) || ''; // beginnt mit +, wenn schon zugesagt
    user ??= (await loginFlow(sb, Boolean(invite))).user;
    try {
      profile = await loadProfile(user);
      if (invite) {
        const result = await inviteFlow(sb, { name: profile.name, code: invite.replace('+', ''), sure: invite.startsWith('+') });
        local.set(INVITE, '');
        if (result) { local.set('fk-hh', result.id); joined ||= result.joined; }
      }
      groups = await loadHouseholds();
      const found = groups.find((h) => h.id === local.get('fk-hh')) || groups[0] || null; // ohne Gruppe geht es trotzdem in die App
      if (found && last?.linked !== `${user.id}/${found.id}`) await linkAccount(user, found, profile.name);
      household = found; settled = true;
    } catch (e) {
      if (isOffline(e) && last?.user.id === user.id) resume();
      else if (isOffline(e)) await retryScreen('Keine Verbindung', 'Die App erreicht die Datenbank gerade nicht. Prüfe dein Internet und versuche es noch einmal.');
      else if ([401, 403].includes(e.status) || /jwt/i.test(e.message)) { // Anmeldung ungültig, z. B. Konto gelöscht: sauber neu anmelden statt im Kreis
        console.error(e);
        await sb.auth.signOut({ scope: 'local' }).catch(() => {});
        user = null;
      } else { console.error(e); await retryScreen('Das hat nicht geklappt', friendly(e)); }
    }
  }
  if (joined) await installFlow();
  local.set('fk-hh', household?.id || '');
  const remember = (h) => {
    groups = groups.map((g) => (g.id === h?.id ? h : g));
    local.set('fk-last', JSON.stringify({ user: { id: user.id, email: user.email }, household: h, groups, profile, linked: h ? `${user.id}/${h.id}` : '' }));
  };
  remember(household);
  hideGate();
  try { navigator.storage?.persist?.(); } catch { /* nicht überall verfügbar */ }

  let freshFn = () => {};
  let errorFn = console.error;
  const cache = household ? cacheFor(`${user.id}/${household.id}`) : { read: async () => null, write: async () => {}, clear: async () => {} };
  const store = createStore({
    remote: household ? remoteFor(household.id) : soloRemote(user, () => profile), cache, newId: newUid,
    onStatus: (t) => statusFn(t), onError: (e) => errorFn(e), onFresh: () => freshFn(),
  });
  await store.start();
  const channel = household && connect(store, household.id);
  started = true;
  const leave = async () => { leaving = true; local.set('fk-last', 'null'); local.set('fk-name', ''); await clearCache(); };
  /** Andere Gruppe öffnen: neu starten, so bleiben die Daten der Gruppen sauber getrennt. */
  const open = (id) => { leaving = true; local.set('fk-hh', id); location.reload(); };
  /** Diese Gruppe gibt es für das Konto nicht mehr: angemeldet bleiben und mit der nächsten Gruppe weitermachen, oder ohne. */
  const gone = async (notice) => {
    if (leaving) return;
    leaving = true;
    groups = groups.filter((g) => g.id !== household.id);
    remember(groups[0] || null);
    await cache.clear();
    try { sessionStorage.setItem(NOTICE, notice); } catch { /* dann ohne Hinweis */ }
    open(groups[0]?.id || '');
  };
  const assets = createPhotoStore(household?.id, `konto/${user.id}`);
  let notice = '';
  try { notice = sessionStorage.getItem(NOTICE) || ''; sessionStorage.removeItem(NOTICE); } catch { /* egal */ }
  return {
    store, uid: user.id, email: user.email, household, groups, assets, notice,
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
      const now = await loadHouseholds();
      if (leaving) return household;
      if (!household) { if (now.length) open(now[0].id); return null; } // inzwischen auf einem anderen Gerät beigetreten
      groups = now;
      const h = groups.find((x) => x.id === household.id);
      if (!h) { await gone(`„${household.name}“ gibt es für dich nicht mehr: Die Gruppe wurde gelöscht oder du wurdest entfernt.`); return household; }
      remember(h);
      this.groups = groups;
      return h;
    },
    group: {
      open,
      async create(name) { open(await run(sb.rpc('create_group', { p_name: name, p_member: profile.name }))); },
      /** @returns {boolean} false, wenn im Text kein Einladungslink steckt */
      join(text) {
        const code = readInvite(text);
        if (code) { local.set(INVITE, code); location.reload(); }
        return Boolean(code);
      },
      /** Einladungen, die das Konto noch nicht angenommen hat. @returns {Promise<{ id: string, name: string, code: string }[]>} */
      invites: () => run(sb.rpc('my_invites')),
      accept(code) { local.set(INVITE, `+${code}`); location.reload(); },
      dropInvite: (id) => run(sb.rpc('drop_invite', { p_household: id })),
      /** @param {string} [userId]  fremdes Konto entfernen; ohne Angabe selbst verlassen */
      async leave(userId) {
        await run(sb.rpc('leave_group', { p_household: household.id, p_user: userId || null }));
        if (!userId) await gone(`Du hast „${household.name}“ verlassen.`);
      },
      async delete() {
        await run(sb.rpc('delete_group', { p_household: household.id }));
        await withTimeout(channel.send({ type: 'broadcast', event: 'geloescht', payload: {} }), 2000).catch(() => {}); // die anderen merken es sonst erst beim nächsten Abgleich
        await gone(`„${household.name}“ ist gelöscht.`);
      },
      /** Gelöschte Gruppen, die sich noch zurückholen lassen. @returns {Promise<{ id: string, name: string, delete_after: string }[]>} */
      deleted: () => run(sb.rpc('deleted_groups')),
      async restore(id) { await run(sb.rpc('restore_group', { p_household: id })); open(id); },
      renewLink: () => run(sb.rpc('reset_code', { p_household: household.id })),
    },
    inviteLink: (h) => inviteLink(h.invite_code),
    /** Eigenes Profil, gilt in allen Gruppen und auch ganz ohne. @param {{ name?: string, photo?: string, color?: string }} fields */
    async setProfile(fields) {
      await run(sb.rpc('set_profile', { p_household: null, p_fields: fields }));
      profile = { ...profile, ...fields };
      remember(household);
    },
    async changePassword(password) { const { error } = await sb.auth.updateUser({ password }); if (error) throw new Error(friendly(error)); },
    async deleteAccount() {
      if (profile.photo) await assets.delete(profile.photo).catch(() => {});
      const { error } = await sb.rpc('delete_account');
      if (error) throw error;
      await this.signOut();
    },
    feedback: {
      send: (r) => run(sb.from('feedback').insert({ household_id: household?.id || null, kind: r.kind, message: r.message, details: r.details })),
      list: () => run(sb.from('feedback').select('id,kind,message,status,answer,created_at').eq('user_id', user.id).neq('kind', 'crash').order('created_at', { ascending: false }).limit(50)),
    },
    /** Zahlen fürs Admin-Dashboard. Ob das Konto sie sehen darf, prüft die Datenbank. */
    admin: {
      check: () => run(sb.rpc('is_admin')),
      stats: () => run(sb.rpc('admin_stats')),
      /** Link für jemanden, der sein Passwort vergessen hat; '' wenn es kein Konto mit dieser Adresse gibt. */
      async resetLink(email) { const { token } = await call('reset-link', { email }); return token ? resetLink(token) : ''; },
      async signupOpen() {
        const r = await fetch(`${CONFIG.SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: CONFIG.SUPABASE_ANON_KEY } });
        return !(await r.json()).disable_signup;
      },
    },
    /** Fragt die KI hinter Einsteins Chat. @returns {Promise<{ message?: object, error?: string }>} */
    async ask(body) {
      try { return await call('einstein', body); } catch (e) {
        // Fehlt die Funktion, scheitert schon die Vorabfrage des Browsers. Eine einfache Anfrage ohne Vorabfrage zeigt den Grund.
        if (e?.context?.status === 404 || await fetch(`${CONFIG.SUPABASE_URL}/functions/v1/einstein`, { method: 'POST' }).then((r) => r.status === 404, () => false)) return { error: 'einrichten' };
        throw e;
      }
    },
    push: {
      async publicKey() { return (await call('notify', { action: 'key' })).publicKey; },
      send: (kind, messages) => call('notify', { household_id: household.id, kind, messages, contact: location.origin + location.pathname }),
      test: () => call('notify', { action: 'test', contact: location.origin + location.pathname }),
      async save({ endpoint, keys }, prefs) {
        const { error } = await sb.rpc('save_push', { p_household: household?.id || null, p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_prefs: prefs });
        if (error) throw error;
      },
      async remove(endpoint) { const { error } = await sb.from('push_subscriptions').delete().eq('endpoint', endpoint); if (error) throw error; },
    },
  };
}
