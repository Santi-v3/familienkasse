/**
 * Einen Zeitraum begleichen, z. B. den letzten Monat (rein, ohne Oberfläche).
 *
 * Eine Zahlung aus einer Abrechnung merkt sich, wofür sie ist: `settles` ist der letzte Tag des
 * Zeitraums, `settlesFrom` der erste (fehlt: alles davor). Sie zählt zu diesem Zeitraum, auch wenn
 * das Geld erst später fließt. So fängt der nächste Monat bei null an.
 */
import { balances, countsOn, directDebts, settleUp } from './money.js';
import { addMonths, dateIn, monthOf } from './series.js';

const between = (x, from, to) => countsOn(x) >= from && countsOn(x) <= to;

/**
 * Waren nach einer Zahlung alle quitt, ist alles erledigt, was da schon eingetragen war, egal für welchen Tag.
 * Übrig bleibt, was danach dazukam. Ist etwas davon später geändert worden, geht die Rechnung nicht mehr auf und alles zählt mit.
 */
function sinceQuits(expenses, payments) {
  const at = (x) => x.createdAt || '';
  const moments = new Map();
  for (const [key, list] of [['spent', expenses], ['moved', payments]]) {
    for (const x of list) {
      if (!moments.has(at(x))) moments.set(at(x), { spent: [], moved: [] });
      moments.get(at(x))[key].push(x);
    }
  }
  const net = {};
  let quits = null;
  for (const moment of [...moments.keys()].sort()) {
    const { spent, moved } = moments.get(moment);
    const change = balances(spent, moved);
    for (const id in change) net[id] = (net[id] || 0) + change[id];
    if (moved.length && Object.values(net).every((v) => !v)) quits = moment;
  }
  return quits === null ? { expenses, payments } : { expenses: expenses.filter((x) => at(x) > quits), payments: payments.filter((x) => at(x) > quits) };
}

/** Letzter Tag, bis zu dem alle quitt sind; leer, wenn noch nie alles beglichen wurde. */
export function settledUntil(expenses, payments) {
  const ends = [...new Set(payments.map((p) => p.settles).filter(Boolean))].sort().reverse();
  return ends.find((to) => Object.values(balances(expenses.filter((e) => between(e, '', to)), payments.filter((p) => between(p, '', to)))).every((v) => !v)) || '';
}

/** Überschneidet sich der Zeitraum mit einem schon beglichenen, gehört dieser ganz dazu. Sonst würde etwas doppelt gezahlt. */
function widen(payments, from, to) {
  const done = payments.filter((p) => p.settles);
  for (let more = true; more;) {
    more = false;
    for (const { settles, settlesFrom = '' } of done) {
      if (settlesFrom > to || settles < from || (settlesFrom >= from && settles <= to)) continue;
      if (settlesFrom < from) from = settlesFrom;
      if (settles > to) to = settles;
      more = true;
    }
  }
  return { from, to };
}

/** Eine offene Schuld als Bewegung: So lassen sich Schulden mit Zahlungen und miteinander verrechnen. */
const asDebt = ({ from, to, amount }) => ({ from: to, to: from, amount });

/**
 * Wer zahlt wem, damit im Zeitraum alle quitt sind?
 * Spätere Zahlungen ohne Abrechnung tilgen zuerst alte Schulden, drehen sie aber nie um.
 * @param {{ from?: string, to?: string, simplify?: boolean }} o  from leer: alles Offene bis `to`
 * @returns {{ from: string, to: string, transfers: { from: string, to: string, amount: number }[] }}  der Zeitraum, gegebenenfalls erweitert
 */
export function openIn(allExpenses, allPayments, { from = '', to = '9999-12-31', simplify = false } = {}) {
  const { expenses, payments } = sinceQuits(allExpenses, allPayments);
  const period = widen(payments, from, to);
  const solve = (spent, moved) => (simplify ? settleUp(balances(spent, moved)) : directDebts(spent, moved));
  // Was schon ganz beglichen ist, bleibt außen vor: Sonst tauchen alte Schulden im Kreis wieder auf
  const clean = settledUntil(expenses, payments);
  const openAt = (within) => {
    const inside = (x) => within(countsOn(x)) && countsOn(x) > clean;
    let debts = solve(expenses.filter(inside), payments.filter(inside));
    const later = payments.filter((p) => !p.settles && p.kind !== 'income' && !within(p.date) && p.date > clean).sort((a, b) => a.date.localeCompare(b.date));
    for (const p of later) {
      const net = balances([], debts.map(asDebt));
      const owed = simplify ? Math.min(-(net[p.from] || 0), net[p.to] || 0) : debts.find((t) => t.from === p.from && t.to === p.to)?.amount || 0;
      const amount = Math.min(owed, p.amount);
      if (amount > 0) debts = solve([], [...debts.map(asDebt), { from: p.from, to: p.to, amount }]);
    }
    return debts;
  };
  const all = openAt((date) => date <= period.to);
  const before = period.from ? openAt((date) => date < period.from) : [];
  return { ...period, transfers: before.length ? solve([], [...all.map(asDebt), ...before]) : all };
}

/** Zahlungen zum Eintragen. Die Kennung ist auf jedem Gerät dieselbe: Tippen zwei gleichzeitig, entsteht nichts doppelt. */
export function settlementPayments({ from, to, transfers }, { note, today, now, uid, payments }) {
  return transfers.map((t) => {
    const nr = payments.filter((p) => p.settles === to && p.from === t.from && p.to === t.to).length;
    return {
      id: `s-${to}~${t.from}~${t.to}~${nr}`.slice(0, 100),
      doc: { kind: 'transfer', ...t, date: today, note, group: '', settles: to, ...(from ? { settlesFrom: from } : {}), createdAt: now, createdBy: uid, updatedAt: now, updatedBy: uid },
    };
  });
}

export const LAST_DAY = 31;
/** Eingetippter Abrechnungstag: 1 bis 31, leer heißt keiner (0). @returns {number|null}  null: keine gültige Eingabe */
export function parseDay(text) {
  const t = String(text).trim();
  if (!t) return 0;
  const n = /^\d{1,2}\.?$/.test(t) ? parseInt(t, 10) : 0;
  return n >= 1 && n <= LAST_DAY ? n : null;
}
/** Bis wohin ist am Abrechnungstag zu begleichen? Bis zum Ende des Vormonats, am „letzten Tag“ bis heute. Ist der Monat kürzer, zählt sein letzter Tag. */
export function dueUntil(day, today) {
  const month = monthOf(today);
  const last = dateIn(month, LAST_DAY);
  if (day === LAST_DAY) return today === last ? last : dateIn(addMonths(month, -1), LAST_DAY);
  return dateIn(addMonths(month, today >= dateIn(month, day) ? -1 : -2), LAST_DAY);
}
