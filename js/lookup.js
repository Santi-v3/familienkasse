/* Nachschlagen für Einsteins Chat: Was steht in der Kasse? Pures Modul, liest nur.
   Die KI bekommt keine Datenbank, sondern nur diese Werkzeuge. Gerechnet wird hier, mit
   denselben Funktionen wie in der App, damit im Chat nie andere Zahlen stehen als daneben. */
import { CATEGORIES, category, eur, longDate, monthLabel, plain } from './util.js';
import { balances, countsOn, statement } from './money.js';
import { LAST_DAY, openIn, settledUntil } from './settle.js';
import { addMonths, dateIn, monthOf, upcoming } from './series.js';
import { findHelp } from './help.js';

/**
 * @typedef {{ today: string, me: string|null, group: string, people: { id: string, name: string, active: boolean, userId?: string }[],
 *   occasions: { id: string, name: string }[], expenses: object[], payments: object[], series: object[],
 *   simplify: boolean, settleDay?: number }} Book  Kasse, wie sie gerade ist
 */

export const money = (cents) => eur(cents).replace(/\s/g, ' ');
const signedMoney = (cents) => `${cents > 0 ? '+' : ''}${money(cents)}`;
export const sum = (list, value = (x) => x.amount) => list.reduce((s, x) => s + value(x), 0);
const isDay = (s) => /^\d{4}-\d\d-\d\d$/.test(s || '');
const listOf = (x) => (Array.isArray(x) ? x : x ? [x] : []).filter((s) => typeof s === 'string' && s.trim());

export const nameOf = (book, id) => book.people.find((p) => p.id === id)?.name || 'Ehemaliges Mitglied';
/** @returns {string|undefined} Kennung der Person; „ich“ ist, wer fragt */
export function personId(book, name) {
  const key = plain(name).trim();
  if (/^(ich|mir|mich|mein\w*)$/.test(key)) return book.me || undefined;
  return (book.people.find((p) => plain(p.name) === key) || book.people.find((p) => plain(p.name).startsWith(key)))?.id;
}
const categoryId = (name) => { const key = plain(name).trim(); return (CATEGORIES.find((c) => c.id === key || plain(c.name) === key) || CATEGORIES.find((c) => plain(c.name).includes(key)))?.id; };

/** Passt eine Ausgabe zu den Suchwörtern? Steht das Gesuchte nur als Artikel auf dem Bon, zählt nur der Artikel. */
export function match(expense, search) {
  const words = plain(search).split(/\s+/).filter(Boolean);
  const inside = (text) => words.every((w) => plain(text).includes(w));
  if (!words.length || inside(`${expense.title} ${expense.notes || ''}`)) return { amount: expense.amount, items: [] };
  const items = (expense.items || []).filter((it) => inside(it.name));
  return items.length ? { amount: sum(items, (it) => it.price || 0), items } : null;
}

const SORTS = {
  neueste: (a, b) => b.date.localeCompare(a.date) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
  aelteste: (a, b) => a.date.localeCompare(b.date),
  teuerste: (a, b) => b.amount - a.amount,
  guenstigste: (a, b) => a.amount - b.amount,
  zuletzt_eingetragen: (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
};
const ranked = (map) => Object.fromEntries([...map].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, money(v)]));
const count = (list, max, all) => ({ gezeigt: `${Math.min(max, all)} von ${all}`, eintraege: list });

/** Ausgaben auswählen: die gemeinsame Grundlage für KI und feste Antworten. */
export function select(book, { from = '', to = '9999-12-31', cats = [], payer, person, occasion, search = '' } = {}) {
  const found = [];
  for (const e of book.expenses) {
    if (e.date < from || e.date > to || (cats.length && !cats.includes(category(e.cat).id))) continue;
    if ((payer && e.paidBy !== payer) || (person && !e.shares?.[person]) || (occasion && e.group !== occasion)) continue;
    const hit = match(e, search);
    if (hit) found.push({ ...e, amount: hit.amount, whole: e.amount, hits: hit.items });
  }
  return found;
}

function spending(book, a) {
  const wrong = [];
  const known = (names, find, what, all) => listOf(names).flatMap((n) => { const id = find(n); if (id) return [id]; wrong.push(`${what} „${n}“ gibt es nicht. Es gibt: ${all.join(', ')}.`); return []; });
  const person = (n) => personId(book, n);
  const names = book.people.map((p) => p.name);
  const cats = known(a.kategorien, categoryId, 'Kategorie', CATEGORIES.map((c) => c.name));
  const [payer] = known(a.bezahlt_von, person, 'Person', names);
  const [with_] = known(a.beteiligt, person, 'Person', names);
  const [occasion] = known(a.anlass, (n) => book.occasions.find((o) => plain(o.name).includes(plain(n)))?.id, 'Anlass', book.occasions.map((o) => o.name));
  for (const day of [a.von, a.bis]) if (day && !isDay(day)) wrong.push(`Datum „${day}“ bitte als JJJJ-MM-TT.`);
  if (wrong.length) return { fehler: wrong.join(' ') };

  const list = select(book, { from: a.von || '', to: a.bis || '9999-12-31', cats, payer, person: with_, occasion, search: a.suche || '' });
  const total = sum(list);
  const byCat = new Map(); const byMonth = new Map(); const paid = new Map(); const share = new Map();
  const add = (map, key, v) => map.set(key, (map.get(key) || 0) + v);
  const onlyItems = list.some((e) => e.hits.length);
  for (const e of list) {
    add(byCat, category(e.cat).name, e.amount);
    add(byMonth, monthOf(e.date), e.amount);
    if (onlyItems) continue;
    add(paid, e.paidBy, e.amount);
    for (const [id, c] of Object.entries(e.shares || {})) if (c) add(share, id, c);
  }
  const max = Math.min(25, Math.max(1, Math.round(Number(a.anzahl)) || 8));
  const sorted = [...list].sort(SORTS[a.sortierung] || SORTS.neueste).slice(0, max);
  const people = [...new Set([...share.keys(), ...paid.keys()])];
  return {
    zeitraum: a.von || a.bis ? `${a.von || 'Anfang'} bis ${a.bis || 'heute'}` : 'alles bisher',
    anzahl: list.length, summe: money(total),
    ...(onlyItems ? { hinweis: 'Stand das Gesuchte nur als Artikel auf einem Bon, zählt hier nur dieser Artikel.' } : {}),
    ...(byMonth.size > 1 ? { teuerster_monat: topMonth(byMonth), schnitt_pro_monat: money(Math.round(total / byMonth.size)), nach_monat: Object.fromEntries([...byMonth].sort((x, y) => y[0].localeCompare(x[0])).slice(0, 24).map(([ym, v]) => [monthLabel(ym), money(v)])) } : {}),
    ...(byCat.size ? { nach_kategorie: ranked(byCat) } : {}),
    ...(people.length ? { nach_person: Object.fromEntries(people.map((id) => [nameOf(book, id), { eigener_anteil: money(share.get(id) || 0), bezahlt_an_der_kasse: money(paid.get(id) || 0) }])) } : {}),
    ...count(sorted.map((e) => entry(book, e, max <= 3)), max, list.length),
  };
}
function entry(book, e, detailed) {
  const items = e.hits.length ? e.hits : detailed ? (e.items || []).slice(0, 40) : [];
  return {
    datum: e.date, titel: e.title, betrag: money(e.whole), kategorie: category(e.cat).name, bezahlt_von: nameOf(book, e.paidBy),
    anteile: Object.fromEntries(Object.entries(e.shares || {}).filter(([, c]) => c).map(([id, c]) => [nameOf(book, id), money(c)])),
    ...(e.group ? { anlass: book.occasions.find((o) => o.id === e.group)?.name } : {}),
    ...(e.notes ? { notiz: String(e.notes).slice(0, 200) } : {}),
    ...(items.length ? { artikel: items.map((it) => `${it.name} ${money(it.price)}`) } : {}),
    ...(e.createdAt ? { eingetragen_am: e.createdAt.slice(0, 10) } : {}),
  };
}

function moves(book, a) {
  const person = a.person ? personId(book, a.person) : null;
  if (a.person && !person) return { fehler: `Person „${a.person}“ gibt es nicht. Es gibt: ${book.people.map((p) => p.name).join(', ')}.` };
  const list = book.payments.filter((p) => p.date >= (a.von || '') && p.date <= (a.bis || '9999-12-31') && (!person || p.from === person || p.to === person)).sort(SORTS.neueste);
  const max = Math.min(25, Math.max(1, Math.round(Number(a.anzahl)) || 10));
  return {
    anzahl: list.length, summe: money(sum(list)),
    ...count(list.slice(0, max).map((p) => (p.kind === 'income'
      ? { datum: p.date, art: 'Geldeingang', titel: p.title || 'Geldeingang', betrag: money(p.amount), angekommen_bei: nameOf(book, p.to), gehoert: nameOf(book, p.from) }
      : { datum: p.date, art: 'Geldübergabe', von: nameOf(book, p.from), an: nameOf(book, p.to), betrag: money(p.amount), ...(p.note ? { notiz: String(p.note).slice(0, 200) } : {}) })), max, list.length),
  };
}

/** Offene Zahlungen, genau wie auf der Übersicht. */
export const openNow = (book) => openIn(book.expenses, book.payments, { simplify: book.simplify }).transfers;
export const netNow = (book) => balances(book.expenses, book.payments, book.people.filter((p) => p.active).map((p) => p.id));
export const owes = (book, t) => `${nameOf(book, t.from)} schuldet ${nameOf(book, t.to)} ${money(t.amount)}`;
function debts(book) {
  const open = openNow(book);
  const until = settledUntil(book.expenses, book.payments);
  return {
    offen: open.length ? open.map((t) => owes(book, t)) : 'Niemand schuldet etwas.',
    kontostand: Object.fromEntries(Object.entries(netNow(book)).map(([id, c]) => [nameOf(book, id), signedMoney(c)])),
    erklaerung: 'Plus bekommt noch Geld, Minus schuldet noch Geld.',
    ...(until ? { beglichen_bis: until } : {}),
    abrechnungstag: !book.settleDay ? 'keiner festgelegt' : book.settleDay === LAST_DAY ? 'am Monatsende' : `am ${book.settleDay}. jedes Monats`,
  };
}

/** Warum steht jemand so da? Der Satz ist fertig: Plus und Minus deutet die KI sonst gern falsch herum. */
function explain(book, a) {
  const id = personId(book, a.person || 'ich');
  if (!id) return { fehler: `Welche Person? Es gibt: ${book.people.map((p) => p.name).join(', ')}.` };
  const name = nameOf(book, id); const you = id === book.me;
  const ym = /^\d{4}-\d\d/.test(a.monat || '') ? a.monat.slice(0, 7) : '';
  const own = (e) => e.shares?.[id] || 0;
  const s = ym ? statement(book.expenses, book.payments, id, ym)
    : { opening: 0, paid: sum(book.expenses.filter((e) => e.paidBy === id)), share: sum(book.expenses, own), closing: netNow(book)[id] || 0 };
  const kinds = new Set(book.payments.filter((p) => (p.from === id || p.to === id) && (!ym || monthOf(countsOn(p)) === ym)).map((p) => (p.kind === 'income' ? 'Geldeingänge' : 'Geldübergaben')));
  const how = [...kinds].sort().reverse().join(' und ') || 'Geldübergaben';
  const open = ym ? [] : openNow(book).filter((t) => t.from === id || t.to === id);
  const moved = s.closing - s.opening - s.paid + s.share;
  const stands = (c) => (c < 0 ? `${you ? 'schuldest du' : `schuldet ${name}`} den anderen ${money(-c)}` : c > 0 ? `${you ? 'bekommst du' : `bekommt ${name}`} von den anderen ${money(c)}` : `${you ? 'bist du' : `ist ${name}`} quitt`);
  const since = ym ? '' : settledUntil(book.expenses, book.payments) || '';
  const top = book.expenses.filter((e) => e.paidBy !== id && own(e) > 0 && (ym ? monthOf(e.date) === ym : e.date > since)).sort((x, y) => own(y) - own(x)).slice(0, 3);
  return {
    person: name, zeitraum: ym ? monthLabel(ym) : 'alles bisher',
    satz: [
      ...(ym ? [`Am Anfang von ${monthLabel(ym)} ${stands(s.opening)}.`] : []),
      `${you ? 'Du hast' : `${name} hat`} ${money(s.paid)} für alle an der Kasse bezahlt. ${you ? 'Dein' : 'Der'} eigene${you ? 'r' : ''} Anteil an den Ausgaben ist ${money(s.share)}, das ist ${s.share > s.paid ? `${money(s.share - s.paid)} mehr` : s.share < s.paid ? `${money(s.paid - s.share)} weniger` : 'genauso viel'}.`,
      ...(moved ? [moved > 0 ? `Durch ${how} sind ${you ? 'dir' : name} außerdem ${money(moved)} gutgeschrieben.`
        : `Außerdem ${you ? 'hast du' : `hat ${name}`} ${money(-moved)} durch ${how} bekommen, das wird davon abgezogen.`] : []),
      `Unterm Strich ${stands(s.closing)}${open.length > 1 ? `, nämlich: ${open.map((t) => owes(book, t)).join('; ')}` : ''}.`,
    ].join(' '),
    ...(top.length ? { groesste_anteile_an_dem_was_andere_bezahlt_haben: top.map((e) => `${e.title}, ${longDate(e.date).split(', ').pop()}: Anteil ${money(own(e))} von ${money(e.amount)}, bezahlt von ${nameOf(book, e.paidBy)}`) } : {}),
    hinweis: `Gib den Satz sinngemäß weiter und vertausche nichts. ${you ? `Es geht um ${name} selbst: „Du …“.` : `Es geht um ${name}, nicht um die fragende Person. Schreib immer „${name}“, nicht „du“, „er“ oder „sie“.`}`,
  };
}

export const standing = (book) => upcoming(book.series, monthOf(book.today)).map(({ t, fields, day }) => ({
  title: fields.title || (fields.kind === 'income' ? 'Geldeingang' : 'Geldübergabe'), amount: fields.amount, day, until: t.until || '',
  who: fields.paidBy ? `${nameOf(book, fields.paidBy)} bezahlt` : fields.kind === 'income' ? `kommt bei ${nameOf(book, fields.to)} an` : `${nameOf(book, fields.from)} an ${nameOf(book, fields.to)}`,
}));

/** Werkzeuge für die KI. Alle lesen nur; eines zum Ändern gibt es bewusst nicht. */
const RUN = {
  ausgaben: spending,
  zahlungen: moves,
  schulden: debts,
  abrechnung: explain,
  dauerauftraege: (book) => ({ dauerauftraege: standing(book).map((s) => ({ titel: s.title, betrag: money(s.amount), tag_im_monat: s.day, wer: s.who, ...(s.until ? { endet_nach: monthLabel(s.until) } : {}) })) }),
  app_hilfe: (book, a) => { const found = findHelp(String(a.frage || '')); return found.length ? { hilfe: found.map((h) => `${h.title}: ${h.text}`) } : { hilfe: 'Dazu steht nichts in der Hilfe. Sag ehrlich, dass du es nicht weißt, und nenne „Fehler oder Wunsch melden“ in den Einstellungen.' }; },
};
const tool = (name, description, properties = {}, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
const text = (description) => ({ type: 'string', description });
const RANGE = { von: text('erster Tag, JJJJ-MM-TT; weglassen: von Anfang an'), bis: text('letzter Tag, JJJJ-MM-TT; weglassen: bis heute') };
export const TOOLS = [
  tool('ausgaben', 'Sucht Ausgaben und rechnet sie zusammen: Summe, Anzahl, nach Kategorie, Person und Monat, dazu die einzelnen Einträge. Für alle Fragen, wofür und wie viel ausgegeben wurde, was am teuersten war oder was neu eingetragen wurde.', {
    ...RANGE,
    kategorien: { type: 'array', items: { type: 'string', enum: CATEGORIES.map((c) => c.name) }, description: 'nur diese Kategorien' },
    suche: text('Wort aus Titel, Notiz oder Artikel auf dem Bon, z. B. Edeka oder Milch'),
    bezahlt_von: text('nur, was diese Person an der Kasse bezahlt hat. Weglassen bei „Was hat Papa ausgegeben?“: Das ist sein eigener Anteil, siehe nach_person.'),
    beteiligt: text('nur Ausgaben, an denen diese Person einen Anteil hat'),
    anlass: text('nur dieser Anlass, z. B. ein Urlaub'),
    sortierung: { type: 'string', enum: Object.keys(SORTS) },
    anzahl: { type: 'integer', description: 'so viele einzelne Einträge zeigen, höchstens 25. Bei 3 oder weniger stehen auch die Artikel vom Bon dabei.' },
  }),
  tool('schulden', 'Wer schuldet gerade wem wie viel, Kontostand jeder Person, bis wann alles beglichen ist, Abrechnungstag.'),
  tool('abrechnung', 'Erklärt, warum eine Person Geld schuldet oder bekommt, mit den größten Posten.', { person: text('Name'), monat: text('JJJJ-MM, nur wenn nach einem Monat gefragt ist; weglassen: alles bisher') }, ['person']),
  tool('zahlungen', 'Geldübergaben zwischen Personen (Schulden zurückgezahlt) und Geldeingänge wie Kindergeld.', { ...RANGE, person: text('nur mit dieser Person'), anzahl: { type: 'integer' } }),
  tool('dauerauftraege', 'Was sich jeden Monat von selbst einträgt, mit Betrag und Tag.'),
  tool('app_hilfe', 'Anleitung zur App: Wie geht etwas, wo finde ich was, was bedeutet etwas? Vor jeder Antwort zur Bedienung benutzen.', { frage: text('die Frage in Stichwörtern, z. B. Bon scannen') }, ['frage']),
];

/** @returns {string} Ergebnis als Text für die KI; wirft nie */
export function lookup(book, name, args) {
  const run = Object.hasOwn(RUN, name) ? RUN[name] : null;
  if (!run) return JSON.stringify({ fehler: `Dieses Werkzeug gibt es nicht. Es gibt: ${Object.keys(RUN).join(', ')}.` });
  let a = args;
  if (typeof a === 'string') { try { a = JSON.parse(a || '{}'); } catch { return JSON.stringify({ fehler: 'Die Angaben waren kein gültiges JSON.' }); } }
  try { return JSON.stringify(run(book, a && typeof a === 'object' ? a : {})); } catch (e) { console.error(e); return JSON.stringify({ fehler: 'Das ließ sich nicht nachschlagen.' }); }
}

/** Der Monat mit den meisten Ausgaben, über alle Monate. */
const topMonth = (byMonth) => { const [ym, v] = [...byMonth].sort((a, b) => b[1] - a[1])[0]; return `${monthLabel(ym)}: ${money(v)}`; };

/** Die Lage in Kürze: Damit klappen die häufigsten Fragen ohne Nachschlagen. */
export function briefing(book) {
  const ym = monthOf(book.today); const last = addMonths(ym, -1);
  const inMonth = (m) => book.expenses.filter((e) => monthOf(e.date) === m);
  const month = (m) => { const list = inMonth(m); return `${monthLabel(m)}: ${money(sum(list))} (${list.length} Ausgaben)${book.me && list.length ? `. Davon hat ${nameOf(book, book.me)} selbst ${money(sum(list, (e) => e.shares?.[book.me] || 0))} ausgegeben (eigener Anteil) und ${money(sum(list.filter((e) => e.paidBy === book.me)))} an der Kasse für alle bezahlt (nicht zusammenzählen)` : ''}`; };
  const weekday = (new Date(`${book.today}T12:00:00`).getDay() + 6) % 7; // Montag ist 0
  const open = openNow(book);
  const mine = open.filter((t) => t.from === book.me || t.to === book.me); const net = netNow(book)[book.me] || 0;
  const all = new Map();
  for (const e of book.expenses) all.set(monthOf(e.date), (all.get(monthOf(e.date)) || 0) + e.amount);
  return [
    `Heute ist ${longDate(book.today)} (${book.today}). Diese Woche begann am ${shift(book.today, -weekday)}. Letzter Monat: ${last}-01 bis ${dateIn(last, LAST_DAY)}.`,
    `Es fragt: ${book.me ? `${nameOf(book, book.me)}. „Ich“ und „du“ meinen also ${nameOf(book, book.me)}` : 'unbekannt'}.`,
    `Gruppe „${book.group}“: ${book.people.filter((p) => p.active).map((p) => p.name).join(', ')}.${book.people.some((p) => !p.active) ? ` Nicht mehr dabei: ${book.people.filter((p) => !p.active).map((p) => p.name).join(', ')}.` : ''}`,
    ...(book.occasions.length ? [`Anlässe: ${book.occasions.map((o) => o.name).join(', ')}.`] : []),
    `Offen: ${open.length ? `${open.map((t) => owes(book, t)).join('; ')}.` : 'nichts, alle sind quitt.'}${mine.length > 1 && net ? ` ${nameOf(book, book.me)} schuldet zusammen ${money(sum(mine.filter((t) => t.from === book.me)))} und bekommt zusammen ${money(sum(mine.filter((t) => t.to === book.me)))}. Unterm Strich ${net < 0 ? 'schuldet' : 'bekommt'} ${nameOf(book, book.me)} also ${money(Math.abs(net))}.` : ''}`,
    `${month(ym)}. ${month(last)}.`,
    // Ohne die Liste vergleicht die KI nur die Monate, die sie gerade kennt
    ...(all.size > 1 ? [`Ausgaben je Monat: ${[...all].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 24).map(([m, v]) => `${monthLabel(m)} ${money(v)}`).join('; ')}. Am meisten von allen: ${topMonth(all)}.`] : []),
    ...(book.expenses.length ? [`Erster Eintrag am ${book.expenses.reduce((min, e) => (e.date < min ? e.date : min), book.today)}, insgesamt ${book.expenses.length} Ausgaben.`] : ['Es gibt noch keine Ausgaben.']),
  ].join('\n');
}
/** Tag `n` Tage später. */
export function shift(day, n) { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
