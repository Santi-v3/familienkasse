/**
 * Ersatz für js/backend.js, nur zum Ausprobieren und Testen (siehe server.js): dieselbe
 * Schnittstelle mit einer erfundenen Familie, rein im Browser. Nichts wird gespeichert.
 */
import { today, uid as newUid } from './util.js';
import { addMonths, dateIn, monthOf } from './series.js';
import { COLLECTIONS } from './store.js';
import { scan } from './backend.js?echt';

/** Verschiebt die Beispieldaten so, dass sie im laufenden Monat enden. */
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
  for (const c of Object.values(seed.comments)) c.createdAt = addMonths(c.createdAt.slice(0, 7), months) + c.createdAt.slice(7);
  return seed;
}
/**
 * Nachgebaute KI für den Chat: ?ki schlägt nach und antwortet, ?ki=kontingent (limit, stoerung, einrichten …) meldet Fehler.
 * Ohne ?ki ist die KI nicht eingerichtet, und Einstein antwortet nach festen Regeln.
 */
async function ask({ messages }) {
  const mode = new URL(location.href).searchParams.get('ki');
  await new Promise((r) => { setTimeout(r, 900); });
  if (mode === null) return { error: 'einrichten' };
  if (mode === 'kaputt') throw new Error('kaputt');
  if (mode) return { error: mode };
  const found = messages.filter((m) => m.role === 'tool').pop();
  const question = messages.filter((m) => m.role === 'user').pop().content;
  if (/Prüfung der App/.test(question) || /erfinde/i.test(question)) return { message: { content: 'Das waren genau 1.234,56 €.' } };
  if (!found || messages.at(-1).role !== 'tool') return { message: { content: '', tool_calls: [{ id: 'a', type: 'function', function: { name: 'ausgaben', arguments: JSON.stringify({ suche: question.match(/bei (\S+?)[?.!]?$/)?.[1] || '' }) } }] } };
  const { summe, anzahl } = JSON.parse(found.content);
  return { message: { content: `Zusammen waren es **${summe}** bei ${anzahl} Ausgaben. Davon hätte ich viele Würstchen bekommen.` } };
}
const snapshotOf = (map) => ({ docs: [...map].map(([id, d]) => ({ id, data: () => d })), metadata: { fromCache: false } });
export async function init() {
  const seed = shiftToToday(await (await fetch('tests/app/data.json')).json());
  const maps = Object.fromEntries(COLLECTIONS.map((c) => [c, new Map(Object.entries(seed[c] || {}))]));
  const subs = Object.fromEntries(COLLECTIONS.map((c) => [c, new Set()]));
  const emit = (c) => subs[c].forEach((fn) => fn(snapshotOf(maps[c])));
  const reports = [];
  const store = {
    isFresh: () => true,
    apply(c, id, d) { maps[c].set(id, d); emit(c); },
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
  const nothing = async () => {};
  const group = Object.fromEntries(['open', 'create', 'join', 'leave', 'delete', 'renewLink', 'restore'].map((k) => [k, nothing]));
  group.invites = async () => []; group.accept = nothing; group.dropInvite = nothing;
  group.deleted = async () => [{ id: 'alt', name: 'Urlaub Italien', delete_after: new Date(Date.now() + 5.5 * 864e5).toISOString() }];
  const blobs = new Map();
  new MutationObserver(() => {
    for (const img of document.querySelectorAll('img[data-photo]')) { const u = blobs.get(img.dataset.photo); if (u && img.getAttribute('src') !== u) img.src = u; }
  }).observe(document.body, { childList: true, subtree: true });
  return {
    store, uid: 'demo-user', email: 'demo@beispiel.de',
    household, groups: [household], group,
    assets: { async upload(b) { const id = `demo/${newUid()}`; blobs.set(id, URL.createObjectURL(b)); return { id }; }, async delete(id) { blobs.delete(id); } },
    scan, onStatus() {}, signOut() { location.href = './'; },
    async updateHousehold(fields) { return Object.assign(household, fields); },
    async readHousehold() { return household; },
    ask, push: null, async setProfile() {}, changePassword: nothing, deleteAccount: nothing,
    inviteLink: () => `${location.origin}/#einladung=BEISPIEL`,
    admin: { // Dashboard zeigen: ?admin in die Adresse
      async check() { return /[?&]admin\b/.test(location.search); },
      async stats() { return { dbBytes: 31e6, fileBytes: 48e6, fileBytes30: 6e6, files: 210, users: 4, admins: 1, active30: 4, groups: 1, entries: 260, devices: 5, reports: 1, crashes7: 0, backupAt: new Date(Date.now() - 2 * 864e5).toISOString() }; },
      async signupOpen() { return true; },
      async resetLink(email) { return email.startsWith('oma') ? `${location.origin}/#passwort=BEISPIEL123` : ''; },
    },
    feedback: {
      async send(r) { reports.unshift({ ...r, id: newUid(), status: 'open', answer: '', created_at: new Date().toISOString() }); },
      async list() { return reports; },
    },
  };
}
