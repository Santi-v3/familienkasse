/* Einstein, die Hauskatze: Was sagt er zu Stand und Statistik?
   Feste Regeln statt KI, darum offline und ohne dass Daten das Gerät verlassen
   (die KI steckt nur im Chat, siehe chat.js). Pures Modul: bekommt Zahlen, liefert Text. */
import { addMonths, monthOf } from './series.js';

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const month = (ym) => MONTHS[Number(ym.slice(5)) - 1];
/** Ganze Euro reichen beim Erzählen; kleine Beträge genau. */
/** Schulden immer auf den Cent, sonst passt der Satz nicht zu den Zahlen darunter. */
const exact = (cents) => `${(Math.abs(cents) / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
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
const isSame = (now, before) => Math.abs(now - before) < Math.max(500, before * 0.05);
function compare(now, before, label) {
  if (isSame(now, before)) return `Das ist etwa so viel wie ${label}.`;
  return now < before ? `Das sind ${about(before - now)} weniger als ${label}. Schnurr!` : `Das sind ${about(now - before)} mehr als ${label}.`;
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
  if (!total) return 'Hier wurde nichts eingetragen. Nicht mal Leckerlis!';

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
    if (!prev) return `${start} ${top}`;
    const words = compare(total, prev, running ? `bis zum ${day}. ${month(before)}` : `im ${month(before)}`);
    // Was hat sich am stärksten verteuert?
    const old = Object.fromEntries(byCategory(prevList, value));
    const [cat, more] = cats.map(([id, v]) => [id, v - (old[id] || 0)]).sort((a, b) => b[1] - a[1])[0];
    const why = total > prev && !isSame(total, prev) && more >= 2000 ? `Vor allem „${categoryName(cat)}“ ist gestiegen, um ${about(more)}.` : top;
    return `${start} ${words} ${why}`;
  }

  const perMonth = {};
  for (const e of list) perMonth[monthOf(e.date)] = (perMonth[monthOf(e.date)] || 0) + value(e);
  const months = Object.entries(perMonth).sort((a, b) => b[1] - a[1]);
  const start = period === 'year' ? `${key} sind es ${about(total)}` : `Insgesamt sind es ${about(total)}`;
  if (months.length < 2) return `${start}. ${top}`;
  const [ym, most] = months[0];
  return `${start}, im Schnitt ${about(total / months.length)} pro Monat. Am teuersten war der ${month(ym)}${period === 'all' ? ` ${ym.slice(0, 4)}` : ''} mit ${about(most)}. ${top}`;
}

export const greeting = (hour) => (hour < 5 ? 'Noch wach' : hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Hallo' : 'Guten Abend');

/**
 * Kurzer Kommentar auf der Übersicht.
 * @param {{ name: string, hour: number, today: string, people: number, entries: { date: string }[],
 *           owe: { name: string, amount: number }[], get: { name: string, amount: number }[], stats: string }} o
 *   owe: an wen man zahlen muss, get: von wem man noch Geld bekommt, entries: neueste zuerst
 */
export function tellOverview({ name, hour, today, people, entries, owe, get, stats }) {
  const hello = `${greeting(hour)}${name ? `, ${name}` : ''}${hour < 5 ? '?' : '!'}`;
  const say = (text) => `${hello} ${text}`;
  if (people < 2) return say('Ich bin Einstein und rechne hier mit. Lade zuerst im Tab „Gruppe“ die anderen ein.');
  if (!entries.length) return say('Ich bin Einstein und rechne hier mit. Trag die erste Ausgabe ein, dann kann ich euch etwas erzählen.');
  const days = Math.round((Date.parse(today) - Date.parse(entries[0].date)) / 86400000);
  if (days >= 10) return say(`Seit ${days} Tagen hat niemand etwas eingetragen. Habt ihr etwas vergessen?`);
  if (owe.length && get.length) { // beides: Der Unterschied zählt, sonst widerspricht Einstein dem Stand darunter
    const net = sum(get, (x) => x.amount) - sum(owe, (x) => x.amount);
    const who = (list) => (list.length === 1 ? list[0].name : `${list.length} Leute`);
    return say(`${who(get)} ${get.length === 1 ? 'schuldet' : 'schulden'} dir noch ${exact(sum(get, (x) => x.amount))}, und du schuldest ${owe.length === 1 ? who(owe) : `${owe.length} Leuten`} ${exact(sum(owe, (x) => x.amount))}.${net ? ` Unterm Strich ${net > 0 ? 'bekommst du' : 'zahlst du'} ${exact(net)}.` : ' Das gleicht sich aus.'}`);
  }
  if (owe.length === 1) return say(`Du schuldest ${owe[0].name} noch ${exact(owe[0].amount)}. Tippe unten auf die Zeile, wenn du gezahlt hast.`);
  if (owe.length) return say(`Bei ${owe.length} Leuten hast du noch etwas offen, zusammen ${exact(sum(owe, (x) => x.amount))}.`);
  if (get.length) return say(`${get.length === 1 ? get[0].name : `${get.length} Leute`} ${get.length === 1 ? 'schuldet' : 'schulden'} dir noch ${get.length > 1 ? 'zusammen ' : ''}${exact(sum(get, (x) => x.amount))}. Soll ich erinnern? Tippe unten auf die Zeile.`);
  return say(`Alles ausgeglichen. ${stats || 'Schnurr!'}`);
}

/* ---------- Wenn man ihn antippt ---------- */
export const SAYINGS = [
  'Wann gibt’s Essen?',
  'Ich will Suppe.',
  'Ich will Würstchen. Jetzt.',
  'Mein Napf ist halb leer. Also leer.',
  'Ich habe seit elf Minuten nichts gegessen. Elf!',
  'Wer hat da eine Dose aufgemacht? Ich hab’s genau gehört.',
  'Das Würstchen war keine Ausgabe. Das war eine Investition.',
  'Leckerlis teilen wir gerecht auf: alle für mich.',
  'Kann ich Cheeseburger haben?',
  'Ich habe nachgerechnet. Es fehlen Würstchen.',
  'Streicheln kostet 2 €. Bar, bitte.',
  'Ich zahle mit Schnurren. Das ist überall anerkannt.',
  'Ich arbeite hier nicht. Ich wohne hier.',
  'Mach die Tür auf. Nein, doch nicht. Doch. Nein.',
  'Das Glas stand zu nah am Rand. Jetzt nicht mehr.',
  'Ist das ein Karton? Das ist jetzt mein Karton.',
  '3 Uhr nachts. Beste Zeit, um durch die Wohnung zu rennen.',
  'Ich starre nicht die Wand an. Die Wand hat angefangen.',
  'Huh?',
  'Nein.',
  'Miau. Das war Kätzisch für: Suppe.',
  'Eines Tages kriege ich den roten Punkt.',
  'Ich bin nicht dick. Ich bin flauschig.',
  'Die Goldkette ist echt. Frag nicht, wer sie bezahlt hat.',
  'Dein Pulli ist so schön schwarz. Da setz ich mich drauf.',
  'Ich hab dich lieb. Und jetzt Futter.',
  'Montag? Kenn ich nicht. Ich schlafe jeden Tag aus.',
  'Tipp mich ruhig weiter an. Davon gibt’s aber auch kein Essen.',
  'Zieh oben mit dem Finger nach unten. Dann kannst du mich alles fragen.',
];
/**
 * Gibt eine Funktion zurück, die abwechselnd einen Spruch und etwas Wahres liefert.
 * Kein Spruch kommt zweimal, bevor nicht alle dran waren.
 */
export function talker(random = Math.random) {
  let bag = []; let last = ''; let turn = 0;
  return (facts = []) => {
    turn += 1;
    if (turn % 2 === 0 && facts.length) return facts[(turn / 2 - 1) % facts.length];
    if (!bag.length) bag = SAYINGS.filter((s) => s !== last);
    [last] = bag.splice(Math.floor(random() * bag.length), 1);
    return last;
  };
}
/**
 * Kleine Fakten zum letzten Monat, in dem etwas eingetragen wurde.
 * @param {{ expenses: object[], today: string, memberName: (id: string) => string, categoryName: (id: string) => string }} o
 */
export function tellFacts({ expenses, today, memberName, categoryName }) {
  const ym = expenses.map((e) => monthOf(e.date)).filter((k) => k <= monthOf(today)).sort().pop();
  if (!ym) return [];
  const list = expenses.filter((e) => monthOf(e.date) === ym);
  const amount = (e) => e.amount;
  const total = sum(list, amount);
  const biggest = [...list].sort((a, b) => b.amount - a.amount)[0];
  const payers = byCategory(list.map((e) => ({ cat: e.paidBy, amount: e.amount })), amount);
  const [cat, spent] = byCategory(list, amount)[0];
  return [
    payers.length > 1 && payers[0][1] > payers[1][1] ? `Im ${month(ym)} hat ${memberName(payers[0][0])} am meisten bezahlt: ${about(payers[0][1])}.` : '',
    total >= 1500 ? `Im ${month(ym)} habt ihr ${about(total)} ausgegeben. Dafür gäbe es ${String(Math.floor(total / 150)).replace(/\B(?=(\d{3})+$)/g, '.')} Würstchen. Ich sag’s nur.` : '',
    list.length > 1 ? `Größte Ausgabe im ${month(ym)}: „${biggest.title}“ für ${about(biggest.amount)}.` : '',
    cat === 'lebensmittel' ? `${about(spent)} für Lebensmittel im ${month(ym)}. Und wo sind meine Würstchen?` : `Für „${categoryName(cat)}“ ging im ${month(ym)} am meisten weg: ${about(spent)}.`,
  ].filter(Boolean);
}

/* ---------- Was ist passiert, während man weg war? ---------- */
const stamp = (x) => x.updatedAt || x.createdAt || '-';
/** Merkzettel beim Verlassen der App: welche Einträge man in welcher Fassung schon kennt, und der eigene Stand. */
export const remember = (entries, now, net) => ({ at: now.toISOString(), net, seen: Object.fromEntries(entries.map((x) => [x.id, stamp(x)])) });
/**
 * Vergleicht mit dem Merkzettel. Eigene Einträge (auch von einem anderen Gerät) zählen nicht als neu.
 * @returns {{ added: object[], changed: object[], removed: number }}
 */
export function findNews(entries, note, uid) {
  const known = (x) => Object.hasOwn(note.seen, x.id);
  const ids = new Set(entries.map((x) => x.id));
  return {
    added: entries.filter((x) => !known(x) && x.createdBy !== uid),
    changed: entries.filter((x) => known(x) && note.seen[x.id] !== stamp(x) && x.updatedBy && x.updatedBy !== uid),
    removed: Object.keys(note.seen).filter((id) => !ids.has(id)).length,
  };
}
const DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
/** „heute, 14:05 Uhr“, „gestern, 18:30 Uhr“, „Montag“, „3. November“ */
export function when(at, now) {
  const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(at)) / 86400000);
  if (days < 2) return `${days ? 'gestern' : 'heute'}, ${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')} Uhr`;
  return days < 7 ? DAYS[at.getDay()] : `${at.getDate()}. ${MONTHS[at.getMonth()]}`;
}

/* ---------- Im Chat ---------- */
/* Selbst geschrieben, denn die Witze der KI gehen oft daneben. Nie über Schulden oder Geld einer Person, nie mit Beträgen. */
export const QUIPS = {
  essen: [/lebensmittel|einkauf|essen|restaurant|edeka|rewe|aldi|lidl|bäcker/i, [
    'Und wo stehen da meine Würstchen?', 'Leckerlis habe ich auf keinem Bon gefunden. Skandal.', 'Beim nächsten Einkauf bitte Thunfisch. Viel Thunfisch.', 'Jetzt habe ich Hunger. Hatte ich vorher auch schon.']],
  schulden: [/schuld|offen|begleichen|zahlt/i, [
    'Mir schuldet übrigens auch jemand ein Leckerli.', 'Ich nehme als Zahlung auch Würstchen.', 'Bei mir zahlt man mit Kraulen. Klappt immer.']],
  hilfe: [/tipp|„/i, [
    'Ich würde es selbst machen, aber ich habe Pfoten.', 'Wenn es klappt, gibt es ein Leckerli. Für mich.', 'Ganz einfach. Ich drücke auch immer überall drauf.', 'Ich habe das im Schlaf gelernt. Ich schlafe viel.']],
};
const QUIPS_ANY = [
  'Macht ein Leckerli.', 'Mit allen vier Pfoten nachgezählt.', 'So. Und jetzt zurück in meinen Karton.', 'Die Auskunft war gratis. Das Würstchen danach nicht.', 'Mein Napf ist übrigens leer.',
  'Dafür bin ich extra von der Fensterbank aufgestanden.', 'Und jetzt bitte einmal hinter den Ohren kraulen.', 'Fast hätte ich den Zettel dazu vom Tisch geschubst.', 'Hat da gerade jemand eine Dose aufgemacht?', 'Kluge Frage. Trotzdem will ich Suppe.',
];
/**
 * Manchmal ein Spruch hinter einer Auskunft, passend zum Thema. Keiner kommt zweimal, bevor nicht alle passenden dran waren.
 * @returns {(question: string, text: string) => string}  leer: diesmal keiner
 */
export function quipper(random = Math.random) {
  let used = [];
  return (question, text) => {
    if (!/€|„/.test(text) || /leckerli|würstchen/i.test(text) || random() < 0.4) return ''; // beim Plaudern ist er schon selbst lustig
    const topic = Object.values(QUIPS).find(([about]) => about.test(question)) || (/€/.test(text) ? null : QUIPS.hilfe);
    const fits = [...(topic ? topic[1] : []), ...QUIPS_ANY];
    let fresh = fits.filter((q) => !used.includes(q));
    if (!fresh.length) { used = used.filter((q) => !fits.includes(q)); fresh = fits; }
    // Solange es passende zum Thema gibt, kommen die zuerst
    const best = fresh.filter((q) => topic?.[1].includes(q));
    const list = best.length ? best : fresh;
    const quip = list[Math.floor(random() * list.length)];
    used.push(quip);
    return quip;
  };
}
