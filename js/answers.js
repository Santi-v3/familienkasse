/* Antworten ohne KI: für häufige Fragen, ohne Internet und wenn das Gratis-Kontingent aufgebraucht ist.
   Pures Modul mit festen Regeln. Sagt immer dazu, was es gezählt hat; ist die Frage unklar, lieber keine Antwort. */
import { CATEGORIES, MONTHS, category, dayMonth, monthLabel, plain } from './util.js';
import { addMonths, dateIn, monthOf } from './series.js';
import { LAST_DAY } from './settle.js';
import { money, nameOf, openNow, owes, select, shift, standing, sum } from './lookup.js';
import { findHelp } from './help.js';

const NUMBERS = { zwei: 2, drei: 3, vier: 4, funf: 5, sechs: 6, sieben: 7, acht: 8, zehn: 10, zwolf: 12 };
const whole = (ym) => ({ from: `${ym}-01`, to: dateIn(ym, LAST_DAY) });

/** Welcher Zeitraum ist gemeint? @returns {{ from: string, to: string, label: string }|null} label passt hinter „habt ihr“ */
export function periodIn(question, today) {
  const q = plain(question);
  const ym = monthOf(today);
  const weekday = (new Date(`${today}T12:00:00`).getDay() + 6) % 7;
  const year = Number(today.slice(0, 4));
  const yearSpan = (y, label) => ({ from: `${y}-01-01`, to: y === year ? today : `${y}-12-31`, label });
  if (/\bvorgestern\b/.test(q)) { const d = shift(today, -2); return { from: d, to: d, label: 'vorgestern' }; }
  if (/\bgestern\b/.test(q)) { const d = shift(today, -1); return { from: d, to: d, label: 'gestern' }; }
  if (/\bheute\b/.test(q)) return { from: today, to: today, label: 'heute' };
  const last = q.match(/\b(?:letzten|vergangenen|letzte)\s+(\d+|[a-z]+)\s+(tage|wochen|monate)n?\b/);
  const n = last && (Number(last[1]) || NUMBERS[last[1]]);
  if (n) {
    const from = last[2] === 'monate' ? `${addMonths(ym, -n)}${dateIn(addMonths(ym, -n), Number(today.slice(8))).slice(7)}` : shift(today, -(last[2] === 'wochen' ? 7 * n : n) + 1);
    return { from, to: today, label: `in den letzten ${n} ${last[2] === 'tage' ? 'Tagen' : last[2] === 'wochen' ? 'Wochen' : 'Monaten'}` };
  }
  const past = /\b(letzte[nrs]?|vorige[nrs]?|vergangene[nrs]?|vor)\s*/;
  if (new RegExp(`${past.source}woche`).test(q)) return { from: shift(today, -weekday - 7), to: shift(today, -weekday - 1), label: 'letzte Woche' };
  if (/\bwoche\b/.test(q)) return { from: shift(today, -weekday), to: today, label: 'diese Woche' };
  if (new RegExp(`${past.source}monat`).test(q)) { const m = addMonths(ym, -1); return { ...whole(m), label: `im ${monthLabel(m)}` }; }
  if (new RegExp(`${past.source}jahr`).test(q)) return yearSpan(year - 1, `im Jahr ${year - 1}`);
  const at = MONTHS.findIndex((m) => new RegExp(`\\b${plain(m)}s?\\b`).test(q));
  const named = Number(q.match(/\b(20\d\d)\b/)?.[1]);
  if (at >= 0) {
    const y = named || (at + 1 > Number(today.slice(5, 7)) ? year - 1 : year);
    const m = `${y}-${String(at + 1).padStart(2, '0')}`;
    return /\b(seit|ab)\b/.test(q) ? { from: `${m}-01`, to: today, label: `seit ${monthLabel(m)}` } : { ...whole(m), label: `im ${monthLabel(m)}` };
  }
  if (named) return yearSpan(named, `im Jahr ${named}`);
  if (/\b(dieses|im|pro) jahr\b/.test(q)) return yearSpan(year, `dieses Jahr`);
  if (/\b(diesen|dieser|im|aktuellen) monat\b/.test(q)) return { from: `${ym}-01`, to: today, label: `im ${monthLabel(ym)}` };
  if (/\b(insgesamt|uberhaupt|bisher|jemals|gesamt|alles)\b/.test(q)) return { from: '', to: today, label: 'bisher insgesamt' };
  return null;
}

/** Wörter, an denen man eine Kategorie erkennt; die ersten Treffer zählen. */
const TOPICS = [
  ['restaurant', /essen gehen|essen gegangen|restaurant|lieferdienst|\bcafes?\b/], ['lebensmittel', /lebensmittel|\bessen\b|supermarkt|\beinkauf/],
  ['haushalt', /\bhaushalt/], ['wohnen', /\bwohn|nebenkosten|\bmiete\b|\bstrom\b/], ['mobilitaet', /\bautos?\b|mobilitat|\btank|\bbenzin/], ['freizeit', /freizeit|\bkino\b/],
  ['urlaub', /\burlaub|\breisen?\b/], ['gesundheit', /gesundheit|apotheke|\barzt/], ['kinder', /\bkinder\b|\bschule\b|\bkita\b/], ['geschenke', /geschenk/], ['sonstiges', /sonstiges/],
];
/** Wörter, die an der Antwort nichts ändern. Bleibt ein anderes übrig, ist es ein Suchwort, oder die Frage ist unklar. */
const COMMON = new Set(`wie viel viele wieviel hoch was wer wen wem welche welcher welches wofur geld euro haben habt hat habe hast hatten hatte wir ich ihr er sie es uns euch mir mich du dir dich
  mein meine meinen meiner meinem unser unsere unseren unserer der die das den dem des ein eine einen einem einer in im am an auf fur von vom bei beim zu zum zur und ist sind war waren wurde wurden
  ausgegeben ausgaben ausgabe gekostet kosten kostet kostete bezahlt gezahlt ausgelegt vorgestreckt summe anteil betrag einkauf einkaufe eintrag eintrage eingetragen gekauft alles alle insgesamt bisher uberhaupt jemals gesamt zusammen
  monat monats monate monaten woche wochen tag tage tagen jahr jahre jahres dieser diesen dieses diese letzte letzten letzter letztes vorige vorigen voriges vergangene vergangenen vergangenes aktuellen seit ab vor
  heute gestern vorgestern eigentlich denn schon noch so bitte mal ging gingen drauf raus gerade aktuell etwa ungefahr durchschnitt schnitt durchschnittlich einstein sag zeig zeige nenne gib
  teuerste teuersten teuerster teuer grosste grossten hochste hochsten meisten neueste neuesten neue neuen neues neu zuletzt person personen jeder jede ${MONTHS.map(plain).join(' ')} ${Object.keys(NUMBERS).join(' ')}`.split(/\s+/));
const tokens = (text) => plain(text).split(/[^a-z0-9]+/).filter(Boolean);
/** Im Text genannte Personen, auch nur mit Vornamen oder als „Papas“. */
const mentioned = (words, book) => book.people.filter((p) => { const parts = tokens(p.name); const [first] = parts; return first && (words.includes(first) || words.includes(`${first}s`)) && (parts.length === 1 || book.people.filter((o) => tokens(o.name)[0] === first).length === 1 || parts.every((x) => words.includes(x))); });

/**
 * Wonach wird gefragt? Kategorie, Anlass, Person und Suchwort aus der Frage.
 * @returns {{ person?: string, cats?: string[], occasion?: string, search?: string, about: string }|null} null: nicht sicher verstanden
 */
function scopeOf(question, book) {
  let q = plain(question);
  const people = mentioned(tokens(q), book);
  if (people.length > 1) return null;
  const person = people[0]?.id || (/\b(ich|mir|mich|mein\w*)\b/.test(q) ? book.me : null);
  const occasion = book.occasions.find((o) => q.includes(plain(o.name)));
  if (occasion) q = q.replace(plain(occasion.name), ' ');
  const cat = CATEGORIES.find((c) => q.includes(plain(c.name)))?.id || TOPICS.find(([, re]) => re.test(q))?.[0];
  if (cat) { q = q.replace(plain(category(cat).name), ' '); for (const [id, re] of TOPICS) if (id === cat) q = q.replace(new RegExp(`${re.source}[a-z]*`, 'g'), ' '); }
  const names = new Set(people.flatMap((p) => tokens(p.name).flatMap((n) => [n, `${n}s`])));
  const rest = tokens(q).filter((w) => !COMMON.has(w) && !names.has(w) && !/^\d+$/.test(w));
  const search = rest.join(' ');
  // „für Edeka“ ist sicher ein Suchwort, ein anderes übriges Wort nur, wenn es so in der Kasse steht
  if (search && !(rest.length === 1 && new RegExp(`\\b(fur|bei|beim)( den| die| das| dem)? ${rest[0]}\\b`).test(q)) && !select(book, { search }).length) return null;
  const about = [occasion && `„${occasion.name}“`, cat && category(cat).name, search && `„${question.split(/[^\p{L}\p{N}]+/u).filter((w) => rest.includes(plain(w))).join(' ')}“`].filter(Boolean);
  return { person, occasion: occasion?.id, cats: cat ? [cat] : [], search, about: about.length ? `für ${about[0]}${about.length > 1 ? ` (${about.slice(1).join(', ')})` : ''}` : '' };
}

const list = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} und ${parts[parts.length - 1]}`);
const line = (e) => `– ${e.title || 'Ausgabe'}: ${money(e.amount)}, ${dayMonth(e.date)}`;
const upper = (s) => s[0].toUpperCase() + s.slice(1);

function sayDebts(q, book) {
  let open = openNow(book);
  if (!open.length) return 'Gerade schuldet niemand etwas. Alle sind quitt. Schnurr!';
  const others = mentioned(tokens(q), book).map((p) => p.id).filter((id) => id !== book.me);
  const mine = /\b(ich|mir|mich|mein\w*)\b/.test(q) && book.me;
  const about = (id) => (t) => t.from === id || t.to === id;
  for (const id of others) open = open.filter(about(id));
  if (mine) open = open.filter(about(book.me));
  if (!open.length) {
    const who = [...(mine ? ['dir'] : []), ...others.map((id) => nameOf(book, id))];
    return `${who.length > 1 ? `Zwischen ${list(who)}` : `Bei ${who[0]}`} ist gerade nichts offen.`;
  }
  const say = (t) => (t.from === book.me ? `Du schuldest ${nameOf(book, t.to)} ${money(t.amount)}` : t.to === book.me ? `${nameOf(book, t.from)} schuldet dir ${money(t.amount)}` : owes(book, t));
  return open.length === 1 ? `${say(open[0])}.` : `Das ist gerade offen:\n${open.map((t) => `– ${say(t)}`).join('\n')}`;
}

function saySpent(question, q, book) {
  const scope = scopeOf(question, book);
  if (!scope) return null;
  const { person, search, cats, occasion, about } = scope;
  const period = periodIn(question, book.today) || (search || occasion || /\b(durchschnitt|schnitt)/.test(q) ? { from: '', to: book.today, label: 'bisher insgesamt' } : periodIn('diesen Monat', book.today));
  const found = select(book, { from: period.from, to: period.to, cats, occasion, search });
  const paid = person && /\b(bezahlt|gezahlt|ausgelegt|vorgestreckt)\b/.test(q);
  if (!found.length) return search ? `Zu ${about.replace('für ', '')} finde ich ${period.from ? period.label : 'bisher'} nichts.` : `${upper(period.label)} steht ${about ? `${about} ` : ''}nichts in der Kasse.`;
  const n = (k) => `${k} ${k === 1 ? 'Ausgabe' : 'Ausgaben'}`;
  const topic = about ? ` ${about}` : '';
  if (person && !found.some((e) => e.hits.length)) {
    const mine = person === book.me;
    const own = found.filter((e) => (paid ? e.paidBy === person : e.shares?.[person]));
    const total = sum(own, (e) => (paid ? e.amount : e.shares[person]));
    const who = mine ? 'du' : nameOf(book, person);
    return paid ? `${upper(period.label)} ${mine ? 'hast' : 'hat'} ${who}${topic} ${money(total)} an der Kasse bezahlt (${n(own.length)}).`
      : `${upper(period.label)} ${mine ? 'ist dein Anteil' : `ist der Anteil von ${who}`}${topic} ${money(total)} (${n(own.length)}). Zusammen waren es ${money(sum(found))}.`;
  }
  const total = sum(found);
  const top = !cats.length && !search && !occasion ? topCategory(found) : '';
  return `${upper(period.label)} habt ihr${topic} ${money(total)} ausgegeben (${n(found.length)}).${top}${search && found.length > 1 && found.length <= 4 ? `\n${found.map(line).join('\n')}` : ''}`;
}
function topCategory(found) {
  const by = new Map();
  for (const e of found) by.set(category(e.cat).name, (by.get(category(e.cat).name) || 0) + e.amount);
  const [name, total] = [...by].sort((a, b) => b[1] - a[1])[0];
  return by.size > 1 ? ` Am meisten ging für ${name} drauf: ${money(total)}.` : '';
}
function sayTop(question, book) {
  const scope = scopeOf(question, book);
  if (!scope) return null;
  const { person, cats, search, occasion, about } = scope;
  const period = periodIn(question, book.today) || periodIn('diesen Monat', book.today);
  const found = select(book, { from: period.from, to: period.to, cats, occasion, search, person }).sort((a, b) => b.amount - a.amount).slice(0, 3);
  if (!found.length) return `${upper(period.label)} steht ${about ? `${about} ` : ''}nichts in der Kasse.`;
  return `Am teuersten war ${period.label}:\n${found.map(line).join('\n')}`;
}
function sayNewest(question, book) {
  const scope = scopeOf(question, book);
  if (!scope) return null;
  const found = select(book, scope).sort((a, b) => (b.createdAt || b.date).localeCompare(a.createdAt || a.date)).slice(0, 5);
  return found.length ? `Zuletzt eingetragen:\n${found.map((e) => `${line(e)}, bezahlt von ${nameOf(book, e.paidBy)}`).join('\n')}` : 'Es steht noch keine Ausgabe in der Kasse.';
}
/** Wer hat wie viel an der Kasse bezahlt? */
function sayWho(question, book) {
  const scope = scopeOf(question, book);
  if (!scope) return null;
  const period = periodIn(question, book.today) || periodIn('diesen Monat', book.today);
  const paid = new Map();
  for (const e of select(book, { ...scope, person: null, from: period.from, to: period.to })) paid.set(e.paidBy, (paid.get(e.paidBy) || 0) + e.amount);
  if (!paid.size) return `${upper(period.label)} steht ${scope.about ? `${scope.about} ` : ''}nichts in der Kasse.`;
  return `${upper(period.label)} an der Kasse bezahlt${scope.about ? `, ${scope.about}` : ''}:\n${[...paid].sort((a, b) => b[1] - a[1]).map(([id, c]) => `– ${nameOf(book, id)}: ${money(c)}`).join('\n')}`;
}
function saySeries(book) {
  const all = standing(book);
  return all.length ? `Das trägt sich jeden Monat von selbst ein:\n${all.map((s) => `– ${s.title}: ${money(s.amount)}, am ${s.day}., ${s.who}`).join('\n')}` : 'Es gibt noch keine Daueraufträge. Beim Eintragen kannst du bei „Wiederholen“ „Jeden Monat“ wählen.';
}

/** @param {string} question @param {import('./lookup.js').Book} book @returns {string|null} null, wenn die Regeln die Frage nicht sicher verstehen */
export function answer(question, book) {
  const q = plain(question).trim();
  const help = (least) => { const [best] = findHelp(question, 1); return best && best.score >= least ? best.text : null; };
  if (/^(hallo|hi|hey|servus|moin|guten (morgen|tag|abend)|miau)( einstein)?[^a-z]*$/.test(q)) return 'Miau! Frag mich etwas über eure Ausgaben oder die App.';
  if (/^(danke|vielen dank|dankeschon|super|toll)\b/.test(q) && q.length < 30) return 'Gern. Ich nehme auch Würstchen.';
  if (/\bwer bist du\b|\bwie heisst du\b/.test(q)) return 'Ich bin Einstein, euer Kater. Ich kenne alle Einträge in der Kasse und weiß, wie die App geht.';
  if (/\bwie (?!viel|hoch|teuer|oft|steh|war|ist)[a-z]|\bwo (find|ist|kann|sehe|steht|stell|geht|schalt|andere)|\bwas (bedeutet|heisst|ist ein|sind|macht)\b|\b(kann|konnen) (ich|man|wir)\b|\bfunktioniert\b|\bwarum\b|\bwieso\b/.test(q)) return help(2);
  if (/schuld|\boffen\b|quitt|\bbekomm|\bkrieg|begleich|beglichen|ausgleich|kontostand|mein stand/.test(q)) return sayDebts(q, book);
  if (/dauerauftr|regelmassig|jeden monat|monatlich/.test(q)) return saySeries(book);
  if (/teuerst|grosst|hochst|am meisten gekostet/.test(q)) return sayTop(question, book);
  if (/neueste|zuletzt|(letzten?|neuen?) (eintrag|eintrage|ausgabe|ausgaben|einkauf|einkaufe)|neu eingetragen|\bneues\b/.test(q)) return sayNewest(question, book);
  if (/\bwer\b.*(bezahlt|gezahlt|ausgegeben|ausgelegt)/.test(q)) return sayWho(question, book);
  if (/wie ?viel|ausgegeben|\bausgaben?\b|gekostet|gekauft|\bkoste(n|t)\b|\bsumme\b|bezahlt|gezahlt|\banteil\b/.test(q)) return saySpent(question, q, book);
  return help(3);
}

/** Vorschläge zum Antippen, passend zu dem, was da ist. Alle beantworten schon die festen Regeln. */
export function suggestions(book) {
  if (!book.expenses.length) return ['Wie trage ich eine Ausgabe ein?', 'Wie scanne ich einen Bon?', 'Wie lade ich andere ein?'];
  const month = MONTHS[Number(book.today.slice(5, 7)) - 1];
  const early = Number(book.today.slice(8)) < 5;
  const at = early ? 'letzten Monat' : `im ${month}`;
  return [
    book.people.filter((p) => p.active).length > 1 ? (book.me ? 'Was ist bei mir offen?' : 'Wer schuldet wem?') : null,
    `Wie viel haben wir ${at} ausgegeben?`,
    `Was war ${at} am teuersten?`,
    'Was wurde zuletzt eingetragen?',
    'Wie begleichen wir den Monat?',
  ].filter(Boolean);
}
