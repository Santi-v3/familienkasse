/* Einstein, die Hauskatze: Was sagt er zu Stand und Statistik?
   Feste Regeln statt KI-Dienst, darum kostenlos, offline und ohne dass Daten das Gerät
   verlassen. Pures Modul: bekommt Zahlen, liefert { pose, text }. */
import { addMonths, monthOf } from './series.js';

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const month = (ym) => MONTHS[Number(ym.slice(5)) - 1];
/** Ganze Euro reichen beim Erzählen; kleine Beträge genau. */
export const about = (cents) => (Math.abs(cents) >= 2000
  ? `${String(Math.round(Math.abs(cents) / 100)).replace(/\B(?=(\d{3})+$)/g, '.')} €`
  : `${(Math.abs(cents) / 100).toFixed(2).replace('.', ',')} €`);
const sum = (list, value) => list.reduce((s, e) => s + value(e), 0);
const byCategory = (list, value) => {
  const map = {};
  for (const e of list) map[e.cat] = (map[e.cat] || 0) + value(e);
  return Object.entries(map).sort((a, b) => b[1] - a[1]);
};

/** Vergleich in Worten; unter 5 % oder 5 € gilt als gleich. */
function compare(now, before, label) {
  const diff = now - before;
  if (Math.abs(diff) < Math.max(500, before * 0.05)) return { pose: 'cool', text: `Das ist etwa so viel wie ${label}.` };
  return diff < 0
    ? { pose: 'froh', text: `Das sind ${about(diff)} weniger als ${label}. Schnurr!` }
    : { pose: 'streng', text: `Das sind ${about(diff)} mehr als ${label}.` };
}

/**
 * Erzählt die Statistik.
 * @param {{ expenses: object[], period: 'month'|'year'|'all', at: string, today: string,
 *           value: (e: object) => number, categoryName: (id: string) => string }} o
 *   expenses: alle Ausgaben (schon nach Person und Anlass gefiltert), at: Monat JJJJ-MM
 */
export function tellStats({ expenses, period, at, today, value, categoryName }) {
  const all = expenses.filter((e) => value(e) > 0);
  const key = period === 'year' ? at.slice(0, 4) : at;
  const list = period === 'all' ? all : all.filter((e) => e.date.startsWith(key));
  const total = sum(list, value);
  if (!total) return { pose: 'streng', text: 'Hier wurde nichts eingetragen. Nicht mal Leckerlis!' };

  const cats = byCategory(list, value);
  const [topCat, topSum] = cats[0];
  const top = cats.length > 1 ? `Am meisten ging für „${categoryName(topCat)}“ weg: ${about(topSum)}.` : `Alles davon war „${categoryName(topCat)}“.`;

  if (period === 'month') {
    const running = at === monthOf(today);
    const before = addMonths(at, -1);
    // Ein laufender Monat wird nur mit den gleichen Tagen des Vormonats verglichen
    const prevList = all.filter((e) => monthOf(e.date) === before && (!running || e.date.slice(8) <= today.slice(8)));
    const prev = sum(prevList, value);
    const day = Number(today.slice(8));
    const start = running ? `Bis heute sind es ${about(total)}.` : `Im ${month(at)} waren es ${about(total)}.`;
    if (!prev) return { pose: 'cool', text: `${start} ${top}` };
    const c = compare(total, prev, running ? `bis zum ${day}. ${month(before)}` : `im ${month(before)}`);
    // Was hat sich am stärksten verteuert?
    const old = Object.fromEntries(byCategory(prevList, value));
    const [cat, more] = cats.map(([id, v]) => [id, v - (old[id] || 0)]).sort((a, b) => b[1] - a[1])[0];
    const why = c.pose === 'streng' && more >= 2000 ? `Vor allem „${categoryName(cat)}“ ist gestiegen, um ${about(more)}.` : top;
    return { pose: c.pose, text: `${start} ${c.text} ${why}` };
  }

  const perMonth = {};
  for (const e of list) perMonth[monthOf(e.date)] = (perMonth[monthOf(e.date)] || 0) + value(e);
  const months = Object.entries(perMonth).sort((a, b) => b[1] - a[1]);
  const start = period === 'year' ? `${key} sind es ${about(total)}` : `Insgesamt sind es ${about(total)}`;
  if (months.length < 2) return { pose: 'cool', text: `${start}. ${top}` };
  const [ym, most] = months[0];
  return { pose: 'cool', text: `${start}, im Schnitt ${about(total / months.length)} pro Monat. Am teuersten war der ${month(ym)}${period === 'all' ? ` ${ym.slice(0, 4)}` : ''} mit ${about(most)}. ${top}` };
}

export const greeting = (hour) => (hour < 5 ? 'Noch wach' : hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Hallo' : 'Guten Abend');

/**
 * Kurzer Kommentar auf der Übersicht.
 * @param {{ name: string, hour: number, today: string, people: number, entries: { date: string }[],
 *           owe: { name: string, amount: number }[], get: { name: string, amount: number }[], stats: { pose: string, text: string } }} o
 *   owe: an wen man zahlen muss, get: von wem man noch Geld bekommt, entries: neueste zuerst
 */
export function tellOverview({ name, hour, today, people, entries, owe, get, stats }) {
  const hello = `${greeting(hour)}${name ? `, ${name}` : ''}${hour < 5 ? '?' : '!'}`;
  const say = (pose, text) => ({ pose, text: `${hello} ${text}` });
  if (people < 2) return say('froh', 'Ich bin Einstein und rechne hier mit. Lade zuerst die anderen ein.');
  if (!entries.length) return say('froh', 'Ich bin Einstein und rechne hier mit. Trag die erste Ausgabe ein, dann kann ich euch etwas erzählen.');
  const days = Math.round((Date.parse(today) - Date.parse(entries[0].date)) / 86400000);
  if (days >= 10) return say('streng', `Seit ${days} Tagen hat niemand etwas eingetragen. Habt ihr etwas vergessen?`);
  if (owe.length && get.length) { // beides: Der Unterschied zählt, sonst widerspricht Einstein dem Stand darunter
    const net = sum(get, (x) => x.amount) - sum(owe, (x) => x.amount);
    const who = (list) => (list.length === 1 ? list[0].name : `${list.length} Leute`);
    return say(net < 0 ? 'streng' : 'cool', `${who(get)} ${get.length === 1 ? 'schuldet' : 'schulden'} dir noch ${about(sum(get, (x) => x.amount))}, und du schuldest ${owe.length === 1 ? who(owe) : `${owe.length} Leuten`} ${about(sum(owe, (x) => x.amount))}.${net ? ` Unterm Strich ${net > 0 ? 'bekommst du' : 'zahlst du'} ${about(net)}.` : ' Das gleicht sich aus.'}`);
  }
  if (owe.length === 1) return say('streng', `Du schuldest ${owe[0].name} noch ${about(owe[0].amount)}. Tippe unten auf die Zeile, wenn du gezahlt hast.`);
  if (owe.length) return say('streng', `Bei ${owe.length} Leuten hast du noch etwas offen, zusammen ${about(sum(owe, (x) => x.amount))}.`);
  if (get.length) return say('cool', `${get.length === 1 ? get[0].name : `${get.length} Leute`} ${get.length === 1 ? 'schuldet' : 'schulden'} dir noch ${about(sum(get, (x) => x.amount))}. Soll ich erinnern? Tippe unten auf die Zeile.`);
  return stats ? { pose: 'froh', text: `${hello} Alles ausgeglichen. ${stats.text}` } : say('froh', 'Alles ausgeglichen. Schnurr!');
}
