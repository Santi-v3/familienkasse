/* Admin-Dashboard, rechnender Teil: Wie voll ist was, und muss man etwas tun? Rein und getestet. */
const MB = 1024 ** 2;
const GB = 1024 ** 3;
const DAY = 864e5;

/** Grenzen der kostenlosen Tarife. Ändern die Anbieter etwas, hier anpassen, samt Datum. */
export const LIMITS = { checked: '23.12.2026', db: 500 * MB, files: GB, users: 50000, site: GB, proPrice: '25 $' };

const number = (n, digits) => n.toLocaleString('de-DE', { maximumFractionDigits: digits });
export function size(bytes) {
  if (bytes >= GB) return `${number(bytes / GB, 1)} GB`;
  if (bytes >= MB) return `${number(bytes / MB, bytes < 10 * MB ? 1 : 0)} MB`;
  return `${number(Math.ceil(bytes / 1024), 0)} KB`;
}
/** @returns {{ percent: number, text: string, level: 'ok'|'soon'|'now' }} ab 70 % bald, ab 90 % jetzt */
export function fill(used, limit) {
  const percent = (used / limit) * 100;
  return { percent: Math.min(100, percent), text: percent > 0 && percent < 1 ? 'unter 1 %' : `${Math.floor(percent)} %`, level: percent >= 90 ? 'now' : percent >= 70 ? 'soon' : 'ok' };
}
/** Wie lange reicht der Platz, wenn es weitergeht wie in den letzten 30 Tagen? Leer, wenn nichts dazukam. */
export function lasts(used, limit, last30) {
  if (used >= limit) return 'voll';
  if (!(last30 > 0)) return '';
  const months = Math.floor((limit - used) / last30);
  if (months >= 120) return 'reicht über 10 Jahre';
  if (months >= 24) return `reicht etwa ${Math.floor(months / 12)} Jahre`;
  return months < 1 ? 'reicht keinen Monat mehr' : `reicht etwa ${months} ${months === 1 ? 'Monat' : 'Monate'}`;
}
/** Zustand eines GitHub-Ablaufs aus seinem letzten Durchlauf. */
export function runState(run) {
  if (!run) return { text: 'noch nie gelaufen', level: '' };
  if (run.status !== 'completed') return { text: 'läuft gerade', level: '' };
  return run.conclusion === 'success' ? { text: 'in Ordnung', level: 'good' } : ['cancelled', 'skipped'].includes(run.conclusion) ? { text: 'abgebrochen', level: '' } : { text: 'fehlgeschlagen', level: 'now' };
}
/** Der Wachhalter läuft alle 3 Tage. GitHub schaltet geplante Abläufe ab, wenn im Repository 60 Tage nichts passiert. */
export function keepAlive(workflow, run, now = Date.now()) {
  if (workflow && workflow.state !== 'active') return { text: 'abgeschaltet', level: 'now' };
  const last = runState(run);
  if (last.level === 'now' || !run) return last;
  return now - Date.parse(run.updated_at) > 6 * DAY ? { text: 'überfällig', level: 'soon' } : last;
}
/** Die Datenbank sichert sich jeden Sonntag selbst. @param {string|null} at  letzte Sicherung */
export function backup(at, now = Date.now()) {
  if (!at) return { text: 'noch keine', level: 'soon' };
  return now - Date.parse(at) > 8 * DAY ? { text: 'überfällig', level: 'soon' } : { text: 'in Ordnung', level: 'good' };
}

/**
 * Was ist zu tun? Das Dringendste zuerst.
 * @param {{ stats?: object, github?: object, signupOpen?: boolean }} d  fehlende Teile ließen sich nicht laden
 */
export function todo({ stats, github }, now = Date.now()) {
  const list = [];
  const add = (level, text) => list.push({ level, text });
  if (stats) {
    const full = (name, used, limit, then) => { const f = fill(used, limit); if (f.level !== 'ok') add(f.level, `${name} zu ${f.text} voll. ${then}`); };
    full('Datenbank', stats.dbBytes, LIMITS.db, 'Ist sie ganz voll, lässt sich nichts mehr eintragen.');
    full('Foto-Speicher', stats.fileBytes, LIMITS.files, 'Alte Fotos löschen oder aufstocken.');
    full('Konten', stats.active30, LIMITS.users, 'Zeit zum Aufstocken.');
    if (backup(stats.backupAt, now).level !== 'good') add('soon', 'Die wöchentliche Sicherung ist nicht gelaufen.');
    if (stats.overdue > 0) add('soon', 'Gelöschte Gruppen werden nicht aufgeräumt. Prüfe die Funktion „cleanup“ in Supabase.');
    if (stats.crashes7 > 0) add('soon', `${stats.crashes7} ${stats.crashes7 === 1 ? 'Absturz' : 'Abstürze'} in den letzten 7 Tagen.`);
  }
  if (github) {
    if (github.pages?.level === 'now') add('now', 'Die letzte Veröffentlichung ist fehlgeschlagen.');
    if (github.tests?.level === 'now') add('soon', 'Die automatischen Tests sind fehlgeschlagen.');
    if (['soon', 'now'].includes(github.awake?.level)) add('soon', 'Der Wachhalter läuft nicht. Nutzt eine Woche lang niemand die App, pausiert die Datenbank.');
    if (fill(github.bytes, LIMITS.site).level !== 'ok') add('soon', 'Das GitHub-Projekt wird zu groß.');
  }
  return list.sort((a, b) => (a.level === 'now' ? 0 : 1) - (b.level === 'now' ? 0 : 1));
}
