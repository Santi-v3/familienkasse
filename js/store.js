/**
 * Datenspeicher mit Zwischenspeicher und Warteschlange.
 *
 * - Start: sofort mit den zuletzt gesehenen Daten, danach Abgleich mit dem Server.
 * - Schreiben: sofort sichtbar. Fehlt das Internet, wandert die Änderung in die
 *   Warteschlange (`pending`), übersteht einen Neustart und wird später nachgereicht.
 * - Lehnt der Server eine Änderung ab, wird sie zurückgenommen und gemeldet.
 *
 * `remote` und `cache` kommen von außen, darum lässt sich alles ohne Netz testen.
 */
export const COLLECTIONS = ['members', 'groups', 'expenses', 'payments', 'comments'];

/** Verbindungsproblem (vorübergehend) oder echte Ablehnung? Safari meldet „Load failed“. */
export const isOffline = (e) => /failed to fetch|load failed|network|offline|timeout|timed out|aborted/i.test(String(e?.message || e || '')) || e?.status === 0 || e?.status >= 502;

/** Bricht nach `ms` ab, damit nie etwas endlos hängt. */
export const withTimeout = (promise, ms = 12000) => {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); })]).finally(() => clearTimeout(timer));
};

const keyOf = (col, id) => `${col}/${id}`;

export function createStore({ remote, cache, newId, onStatus = () => {}, onError = () => {}, onFresh = () => {} }) {
  const maps = Object.fromEntries(COLLECTIONS.map((c) => [c, new Map()]));
  const subs = Object.fromEntries(COLLECTIONS.map((c) => [c, new Set()]));
  const pending = new Map();  // wartet auf Internet
  const active = new Map();   // gerade unterwegs zum Server
  const recent = new Map();   // während eines Abgleichs dazugekommen; dessen Antwort kennt es noch nicht
  let ready = false;          // es gibt etwas anzuzeigen
  let lastLoad = 0;           // letzter erfolgreicher Abgleich
  let offline = false;

  const snapshot = (c) => ({ docs: [...maps[c]].map(([id, d]) => ({ id, data: () => d })), metadata: { fromCache: !lastLoad } });
  const emit = (c) => { if (ready) subs[c].forEach((fn) => fn(snapshot(c))); };
  const put = (map, id, doc) => { if (doc) map.set(id, doc); else map.delete(id); };

  function status() {
    const n = pending.size;
    if (n) onStatus(`Offline. ${n === 1 ? 'Eine Änderung wird' : `${n} Änderungen werden`} gesichert, sobald wieder Internet da ist.`);
    else onStatus(offline ? 'Offline. Du siehst den letzten Stand.' : '');
  }
  const persist = () => cache.write({ docs: COLLECTIONS.flatMap((c) => [...maps[c]].map(([id, d]) => [c, id, d])), pending: [...pending.values()] }).catch((e) => console.warn('Zwischenspeicher', e));
  let persistTimer = 0;
  const persistSoon = () => { clearTimeout(persistTimer); persistTimer = setTimeout(persist, 400); };

  const push = (op) => (op.doc === null ? remote.remove(op.col, op.id) : op.create ? remote.create(op.col, op.id, op.doc) : remote.write(op.col, op.id, op.doc));

  /** Wartende Änderungen der Reihe nach nachreichen. */
  let flushing = null;
  function flush() {
    flushing ??= (async () => {
      for (const [key, op] of [...pending]) {
        try { await push(op); } catch (e) {
          if (isOffline(e)) { offline = true; return; }
          onError(e, op); // abgelehnt: nicht ewig wiederholen, der Abgleich zeigt gleich den Serverstand
        }
        if (pending.get(key) === op) pending.delete(key);
      }
    })().finally(() => { flushing = null; persist(); status(); });
    return flushing;
  }

  let loading = null;
  function load() {
    loading ??= (async () => {
      try {
        if (pending.size) await flush();
        recent.clear();
        const rows = await remote.fetchAll();
        const fresh = Object.fromEntries(COLLECTIONS.map((c) => [c, new Map()]));
        for (const [col, id, doc] of rows) fresh[col]?.set(id, doc);
        // Was noch unterwegs ist, gilt weiter als letzter Stand
        for (const op of [...recent.values(), ...active.values(), ...pending.values()]) put(fresh[op.col], op.id, op.doc);
        const first = !lastLoad;
        lastLoad = Date.now(); ready = true; offline = false;
        for (const c of COLLECTIONS) {
          // Nur melden, was sich geändert hat, sonst schließt der Abgleich offene Auswahlmenüs
          const same = !first && JSON.stringify([...fresh[c]].sort()) === JSON.stringify([...maps[c]].sort());
          maps[c].clear();
          fresh[c].forEach((d, id) => maps[c].set(id, d));
          if (!same) emit(c);
        }
        persistSoon();
        onFresh();
      } catch (e) {
        if (!isOffline(e)) onError(e);
        offline = true;
      } finally { status(); }
    })().finally(() => { loading = null; });
    return loading;
  }

  async function change(col, id, doc, create = false) {
    const map = maps[col];
    if (!map || !id) throw new TypeError(`Ungültiger Pfad: ${col}/${id}`);
    const key = keyOf(col, id);
    const before = map.get(id);
    const op = { col, id, doc, create };
    put(map, id, doc); emit(col);
    if (pending.size) { pending.set(key, op); await persist(); await flush(); return; } // Reihenfolge wahren
    active.set(key, op);
    try { await push(op); if (loading) recent.set(key, op); } catch (e) {
      if (isOffline(e)) { offline = true; pending.set(key, op); await persist(); status(); return; }
      if (map.get(id) === doc || (doc === null && !map.has(id))) { put(map, id, before || null); emit(col); }
      throw e;
    } finally { if (active.get(key) === op) active.delete(key); }
    persistSoon();
  }

  const store = {
    load,
    get pendingCount() { return pending.size; },
    /** Frisch genug, um automatisch Daueraufträge nachzutragen? */
    isFresh: () => Date.now() - lastLoad < 90000,
    isStale: (ms) => Date.now() - lastLoad > ms,
    /** Zeigt zuerst den Zwischenspeicher; wartet nur dann auf den Server, wenn der leer ist. */
    async start() {
      const saved = await cache.read().catch(() => null);
      if (saved) {
        for (const [col, id, doc] of saved.docs || []) maps[col]?.set(id, doc);
        for (const op of saved.pending || []) pending.set(keyOf(op.col, op.id), op);
        ready = true;
        COLLECTIONS.forEach(emit);
        load();
      } else await load();
    },
    /** Änderung eines anderen Geräts. */
    apply(col, id, doc) {
      if (!maps[col] || pending.has(keyOf(col, id)) || active.has(keyOf(col, id))) return;
      if (loading) recent.set(keyOf(col, id), { col, id, doc });
      put(maps[col], id, doc); emit(col); persistSoon();
    },
    doc(path) {
      const [col, id] = path.split('/');
      return {
        id,
        set: (doc) => change(col, id, doc),
        /** Legt nur an, was es noch nicht gibt; Vorhandenes bleibt unverändert. */
        create: async (doc) => { if (!maps[col].has(id)) await change(col, id, doc, true); },
        update: async (fields) => {
          const cur = maps[col].get(id);
          if (!cur) throw new Error('Eintrag nicht gefunden');
          await change(col, id, { ...cur, ...fields });
        },
        delete: () => change(col, id, null),
      };
    },
    collection: (col) => ({
      doc: (id) => store.doc(keyOf(col, id || newId())),
      onSnapshot(fn) { subs[col].add(fn); if (ready) fn(snapshot(col)); return () => subs[col].delete(fn); },
    }),
  };
  return store;
}
