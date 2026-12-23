import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { TOOLS, briefing, lookup, match, personId } from '../js/lookup.js';
import { answer, periodIn, suggestions } from '../js/answers.js';
import { amountsIn, converse, strayAmounts, tidy } from '../js/ai.js';
import { QUIPS, quipper } from '../js/einstein.js';
import { HELP, findHelp } from '../js/help.js';

const people = [{ id: 'm', name: 'Mama', active: true }, { id: 'p', name: 'Papa', active: true }, { id: 'e', name: 'Emil', active: true }];
const spent = (id, date, title, cat, amount, paidBy, shares, more = {}) => ({ id, date, title, cat, amount, paidBy, shares, createdAt: `${date}T10:00:00Z`, ...more });
const expenses = [
  spent('1', '2026-10-05', 'Rewe', 'lebensmittel', 6000, 'm', { m: 3000, p: 3000 }),
  spent('2', '2026-11-03', 'Edeka', 'lebensmittel', 4000, 'p', { m: 2000, p: 2000 }, { items: [{ name: 'Sekt', price: 899 }, { name: 'Brot', price: 3101 }] }),
  spent('3', '2026-11-20', 'Tanken', 'mobilitaet', 7000, 'p', { m: 3500, p: 3500 }, { notes: 'Fahrt zu Oma' }),
  spent('4', '2026-12-02', 'Weihnachtsbaum', 'geschenke', 3000, 'm', { m: 1000, p: 1000, e: 1000 }, { group: 'w' }),
];
const book = {
  today: '2026-12-23', me: 'm', group: 'Familie', people, occasions: [{ id: 'w', name: 'Weihnachten' }], expenses, simplify: false,
  payments: [{ id: 'z', kind: 'transfer', from: 'p', to: 'm', amount: 500, date: '2026-10-20', note: 'bar', createdAt: '2026-10-20T10:00:00Z' }],
  series: [{ id: 's', title: 'Internet', amount: 3999, date: '2026-01-03', cat: 'wohnen', paidBy: 'p', shares: { m: 2000, p: 1999 }, repeat: 'monthly' }],
};
const see = (name, args) => JSON.parse(lookup(book, name, args));

test('Nachschlagen: Ausgaben mit Filtern, Summen und Personen', () => {
  const nov = see('ausgaben', { von: '2026-11-01', bis: '2026-11-30' });
  assert.equal(nov.summe, '110,00 €');
  assert.deepEqual(nov.nach_kategorie, { 'Auto & Mobilität': '70,00 €', Lebensmittel: '40,00 €' });
  assert.deepEqual(nov.nach_person.Mama, { eigener_anteil: '55,00 €', bezahlt_an_der_kasse: '0,00 €' });
  assert.equal(see('ausgaben', { kategorien: ['Lebensmittel'] }).schnitt_pro_monat, '50,00 €');
  assert.equal(see('ausgaben', { bezahlt_von: 'papa' }).anzahl, 2);
  assert.equal(see('ausgaben', { beteiligt: 'Emil' }).anzahl, 1);
  assert.equal(see('ausgaben', { anlass: 'weihnachten' }).summe, '30,00 €');
  assert.equal(see('ausgaben', { sortierung: 'teuerste', anzahl: 1 }).eintraege[0].titel, 'Tanken');
  assert.equal(see('ausgaben', '{"suche":"oma"}').eintraege[0].notiz, 'Fahrt zu Oma'); // Angaben kommen von der KI als Text
});

test('Nachschlagen: Steht etwas nur auf dem Bon, zählt nur der Artikel', () => {
  const sekt = see('ausgaben', { suche: 'sekt' });
  assert.equal(sekt.summe, '8,99 €');
  assert.equal(sekt.nach_person, undefined); // für einzelne Artikel sind die Anteile nicht bekannt
  assert.deepEqual(sekt.eintraege[0].artikel, ['Sekt 8,99 €']);
  assert.equal(match(expenses[1], 'milch'), null);
});

test('Nachschlagen: Schulden, Abrechnung, Zahlungen und Daueraufträge', () => {
  assert.deepEqual(see('schulden').offen, ['Mama schuldet Papa 20,00 €', 'Emil schuldet Mama 10,00 €']);
  // Der fertige Satz: Aus nackten Plus- und Minuszahlen machte die KI das Gegenteil
  const all = see('abrechnung', { person: 'ich' });
  assert.equal(all.satz, 'Du hast 90,00 € für alle an der Kasse bezahlt. Dein eigener Anteil an den Ausgaben ist 95,00 €, das ist 5,00 € mehr. Außerdem hast du 5,00 € durch Geldübergaben bekommen, das wird davon abgezogen. Unterm Strich schuldest du den anderen 10,00 €, nämlich: Mama schuldet Papa 20,00 €; Emil schuldet Mama 10,00 €.');
  assert.match(all.hinweis, /„Du …“\.$/);
  assert.match(see('abrechnung', { person: 'Papa' }).hinweis, /Schreib immer „Papa“, nicht „du“/);
  assert.deepEqual(all.groesste_anteile_an_dem_was_andere_bezahlt_haben, ['Tanken, 20. November 2026: Anteil 35,00 € von 70,00 €, bezahlt von Papa', 'Edeka, 3. November 2026: Anteil 20,00 € von 40,00 €, bezahlt von Papa']);
  assert.match(see('abrechnung', { person: 'Papa', monat: '2026-10' }).satz, /^Am Anfang von Oktober 2026 ist Papa quitt\. Papa hat 0,00 € .* sind Papa außerdem 5,00 € gutgeschrieben\. Unterm Strich schuldet Papa den anderen 25,00 €\.$/);
  assert.match(see('abrechnung', { person: 'Emil', monat: null }).satz, /Unterm Strich schuldet Emil den anderen 10,00 €/);
  assert.equal(see('zahlungen', { person: 'Papa' }).eintraege[0].art, 'Geldübergabe');
  assert.deepEqual(see('dauerauftraege').dauerauftraege, [{ titel: 'Internet', betrag: '39,99 €', tag_im_monat: 3, wer: 'Papa bezahlt' }]);
});

test('Nachschlagen: Unsinn von der KI ergibt eine Erklärung, keinen Absturz', () => {
  assert.match(see('ausgaben', { kategorien: ['Raumfahrt'] }).fehler, /gibt es nicht\. Es gibt: Lebensmittel/);
  assert.match(see('ausgaben', { bezahlt_von: 'Oma' }).fehler, /Mama, Papa, Emil/);
  assert.match(see('ausgaben', { von: '5. Dezember' }).fehler, /JJJJ-MM-TT/);
  assert.match(see('loeschen', {}).fehler, /gibt es nicht/);
  assert.match(see('constructor', {}).fehler, /gibt es nicht/);
  assert.match(see('ausgaben', '{kaputt').fehler, /JSON/);
  assert.equal(see('ausgaben', 'null').anzahl, 4);
  assert.equal(see('ausgaben', { anzahl: 9999 }).eintraege.length, 4);
});

test('Werkzeuge der KI: nur zum Lesen, die Kasse bleibt unverändert', () => {
  const before = JSON.stringify(book);
  for (const { function: f } of TOOLS) see(f.name, { person: 'Papa', frage: 'Bon scannen' });
  briefing(book);
  assert.equal(JSON.stringify(book), before);
  assert.deepEqual(TOOLS.map((t) => t.function.name), ['ausgaben', 'schulden', 'abrechnung', 'zahlungen', 'dauerauftraege', 'app_hilfe']);
});

test('Lage: wer fragt, was offen ist und die Monate', () => {
  const facts = briefing(book);
  assert.match(facts, /Mittwoch, 23\. Dezember 2026 \(2026-12-23\)\. Diese Woche begann am 2026-12-21\. Letzter Monat: 2026-11-01 bis 2026-11-30/);
  assert.match(facts, /Es fragt: Mama/);
  assert.match(facts, /Emil schuldet Mama 10,00 €\. Mama schuldet zusammen 20,00 € und bekommt zusammen 10,00 €\. Unterm Strich schuldet Mama also 10,00 €\./);
  assert.match(facts, /Dezember 2026: 30,00 € \(1 Ausgaben\)\. Davon hat Mama selbst 10,00 € ausgegeben \(eigener Anteil\) und 30,00 € an der Kasse für alle bezahlt \(nicht zusammenzählen\)\. November 2026: 110,00 €/);
  assert.match(briefing({ ...book, expenses: [], payments: [] }), /Es gibt noch keine Ausgaben/);
});

test('Personen finden', () => {
  assert.equal(personId(book, 'ich'), 'm');
  assert.equal(personId(book, 'EMIL'), 'e');
  assert.equal(personId({ ...book, me: null }, 'ich'), undefined);
  assert.equal(personId(book, 'Oma'), undefined);
});

test('Zeitraum aus der Frage', () => {
  const p = (q, today = '2026-12-23') => { const x = periodIn(q, today); return x && `${x.from} ${x.to}`; };
  assert.equal(p('gestern'), '2026-12-22 2026-12-22');
  assert.equal(p('diese Woche'), '2026-12-21 2026-12-23');
  assert.equal(p('letzte Woche'), '2026-12-14 2026-12-20');
  assert.equal(p('letzten Monat', '2026-01-10'), '2025-12-01 2025-12-31');
  assert.equal(p('im März', '2026-02-10'), '2025-03-01 2025-03-31'); // der letzte März, nicht der nächste
  assert.equal(p('im Oktober 2024'), '2024-10-01 2024-10-31');
  assert.equal(p('seit Oktober'), '2026-10-01 2026-12-23');
  assert.equal(p('letztes Jahr'), '2025-01-01 2025-12-31');
  assert.equal(p('in den letzten drei Monaten', '2026-05-31'), '2026-02-28 2026-05-31');
  assert.equal(p('in den letzten 7 Tagen'), '2026-12-17 2026-12-23');
  assert.equal(p('wer schuldet wem'), null);
});

test('Antworten ohne KI: sagen dazu, was gezählt wurde', () => {
  const says = (q) => answer(q, book);
  assert.equal(says('Wie viel schulde ich Papa?'), 'Du schuldest Papa 20,00 €.');
  assert.equal(says('Schuldet Emil Papa etwas?'), 'Zwischen Papa und Emil ist gerade nichts offen.');
  assert.equal(says('Wie viel haben wir im November für Lebensmittel ausgegeben?'), 'Im November 2026 habt ihr für Lebensmittel 40,00 € ausgegeben (1 Ausgabe).');
  assert.equal(says('Was habe ich letzten Monat ausgegeben?'), 'Im November 2026 ist dein Anteil 55,00 € (2 Ausgaben). Zusammen waren es 110,00 €.');
  assert.equal(says('Wie viel hat Papa im November bezahlt?'), 'Im November 2026 hat Papa 110,00 € an der Kasse bezahlt (2 Ausgaben).');
  assert.equal(says('Wie viel hat der Sekt gekostet?'), 'Bisher insgesamt habt ihr für „Sekt“ 8,99 € ausgegeben (1 Ausgabe).');
  assert.equal(says('Wie viel haben wir für Aldi ausgegeben?'), 'Zu „Aldi“ finde ich bisher nichts.');
  assert.match(says('Was war dieses Jahr am teuersten?'), /– Tanken: 70,00 €, 20\. November/);
  assert.match(says('Wer hat dieses Jahr am meisten bezahlt?'), /– Papa: 110,00 €\n– Mama: 90,00 €/);
  assert.match(says('Welche Daueraufträge haben wir?'), /Internet: 39,99 €, am 3\./);
  assert.match(says('Wie scanne ich einen Bon?'), /„Bon scannen“/);
});

test('Antworten ohne KI: lieber keine als eine falsche', () => {
  for (const q of ['Wie viel haben wir ohne Lebensmittel ausgegeben?', 'Wie viel mehr war es als im Oktober ausgegeben?', 'Wie viel haben Mama und Papa bezahlt?', 'Was ist der Sinn des Lebens?', 'Wie wird das Wetter morgen?', '']) assert.equal(answer(q, book), null, q);
});

test('Vorschläge: Die festen Regeln kennen auf jeden eine Antwort', () => {
  for (const b of [book, { ...book, today: '2026-12-02' }, { ...book, me: null }, { ...book, expenses: [], payments: [] }]) for (const q of suggestions(b)) assert.ok(answer(q, b), q);
});

test('Beträge erkennen und prüfen', () => {
  assert.deepEqual(amountsIn('1.234,56 € und 12 Euro, 7,5€, 3.50 EUR, 1.000 €, 5 Einträge'), [123456, 1200, 750, 350, 100000]);
  const known = ['Summe 110,00 €, Papa 70,25 €'];
  assert.deepEqual(strayAmounts('Es waren 110,00 €.', known), []);
  assert.deepEqual(strayAmounts('Rund 70 €.', known), []); // gerundet
  assert.deepEqual(strayAmounts('39,75 € mehr als Papa', known), []); // Unterschied
  assert.deepEqual(strayAmounts('Zusammen 180,25 €', known), [18025]); // selbst zusammengezählt: Das ergab schon Unsinn wie Anteil plus Kassenbetrag
  assert.deepEqual(strayAmounts('Es waren 99,99 €.', known), [9999]);
});

test('Formatierung entfernen', () => {
  assert.equal(tidy('<think>hm</think>## Ergebnis\n* **Rewe**: 5 €\n- Edeka'), 'Ergebnis\n– Rewe: 5 €\n– Edeka');
});

const call = (name, args) => ({ message: { content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name, arguments: JSON.stringify(args) } }] } });
const talk = (replies, question = 'Was kostete Essen im November?') => {
  const sent = [];
  return converse({ question, history: [], book, send: async (body) => { sent.push(JSON.parse(JSON.stringify(body))); return replies[sent.length - 1]; } }).then((result) => ({ result, sent }));
};

test('Gespräch: Die KI schlägt nach und antwortet mit Beträgen aus der Kasse', async () => {
  const { result, sent } = await talk([call('ausgaben', { von: '2026-11-01', bis: '2026-11-30', kategorien: ['Lebensmittel'] }), { message: { content: 'Im November waren es **40,00 €**.' } }]);
  assert.deepEqual(result, { text: 'Im November waren es 40,00 €.', unsure: [] });
  assert.deepEqual(sent[1].messages.map((m) => m.role), ['user', 'assistant', 'tool']);
  assert.match(sent[1].messages[2].content, /"summe":"40,00 €"/);
});

test('Gespräch: Ein erfundener Betrag wird einmal zurückgewiesen, sonst gekennzeichnet', async () => {
  const wrong = { message: { content: 'Es waren 99,99 €.' } };
  const fixed = await talk([wrong, call('ausgaben', {}), { message: { content: 'Es waren 200,00 €.' } }]);
  assert.deepEqual(fixed.result, { text: 'Es waren 200,00 €.', unsure: [] });
  assert.match(fixed.sent[1].messages.at(-1).content, /Prüfung der App/);
  assert.deepEqual((await talk([wrong, wrong])).result, { text: 'Es waren 99,99 €.', unsure: [9999] });
});

test('Gespräch: endet immer, meldet Fehler und nimmt frühere Nachrichten mit', async () => {
  const endless = await talk(Array(9).fill(call('schulden', {})));
  assert.deepEqual(endless.result, { error: 'leer' });
  assert.equal(endless.sent.length, 5);
  assert.deepEqual(endless.sent[4].tools, []); // zum Schluss muss sie antworten
  assert.deepEqual((await talk([{ error: 'kontingent' }])).result, { error: 'kontingent' });
  const history = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `N${i}`, unsure: [] }));
  let sent;
  await converse({ question: 'Und?', history, book, send: async (body) => { sent = body; return { message: { content: 'Ja.' } }; } });
  assert.equal(sent.messages.length, 9);
  assert.deepEqual(sent.messages[0], { role: 'user', content: 'N12' });
});

test('App-Hilfe: findet das Richtige, und jede Bezeichnung steht so in der App', () => {
  const first = (q) => findHelp(q)[0]?.title;
  assert.equal(first('Wie scanne ich einen Kassenbon?'), 'Bon scannen');
  assert.equal(first('Wie lade ich Oma ein? Mitglied einladen'), 'Andere einladen');
  assert.equal(first('Passwort vergessen'), 'Passwort und Konto');
  assert.equal(first('Wie lösche ich einen Eintrag?'), 'Eintrag ändern oder löschen');
  assert.equal(first('Wo stelle ich den Dunkelmodus ein?'), 'Hell, dunkel und Schriftgröße');
  assert.equal(first('Wie mache ich einen Dauerauftrag?'), 'Dauerauftrag');
  assert.deepEqual(findHelp('xyz'), []);
  const own = ['help.js', 'answers.js', 'lookup.js', 'einstein.js'];
  const app = readdirSync(new URL('../js/', import.meta.url)).filter((f) => !own.includes(f)).map((f) => readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8')).join('\n') + readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const h of HELP) for (const [, label] of h.text.matchAll(/„([^“]+)“/g)) assert.ok(new RegExp(`['">}]${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"<]`).test(app), `„${label}“ (${h.title}) gibt es in der App nicht`);
});

test('Einstein kennt den teuersten Monat über alle Monate, nicht nur die letzten zwei', () => {
  const e = (date, amount) => ({ id: date, title: 'x', category: 'sonstiges', date, amount, paidBy: book.me, shares: { [book.me]: amount } });
  const b = { ...book, today: '2026-12-23', payments: [], expenses: [e('2026-08-10', 147257), e('2026-11-10', 50309), e('2026-12-10', 65944)] };
  assert.match(briefing(b), /Am meisten von allen: August 2026: 1\.472,57\s€/);
  assert.match(JSON.parse(lookup(b, 'ausgaben', {})).teuerster_monat, /^August 2026/);
  assert.doesNotMatch(briefing({ ...b, expenses: [e('2026-12-10', 100)] }), /je Monat/);
});

test('Einsteins Sprüche: manchmal, passend zum Thema, ohne Wiederholung und nie mit Betrag', () => {
  const q = quipper(() => 0.5);
  const food = Array.from({ length: 14 }, () => q('Was haben wir für Lebensmittel ausgegeben?', 'Es waren 5,00 €.'));
  assert.equal(new Set(food).size, 14);
  assert.ok(food.slice(0, 4).every((x) => QUIPS.essen[1].includes(x)));
  assert.ok(q('Was haben wir für Lebensmittel ausgegeben?', 'Es waren 5,00 €.')); // von vorn, wenn alle dran waren
  assert.ok(QUIPS.hilfe[1].includes(quipper(() => 0.5)('Wo finde ich das?', 'Im Tab „Gruppe“.')));
  assert.equal(quipper(() => 0.1)('Wie viel?', '5,00 €'), ''); // nicht jedes Mal
  assert.equal(q('Magst du Hunde?', 'Mrrr, nein.'), ''); // beim Plaudern ist die KI selbst dran
  for (const [, list] of Object.values(QUIPS)) for (const x of list) assert.doesNotMatch(x, /\d|€|\bKI\b/);
});

test('Katzenlaute bekommen ein Satzzeichen', () => {
  assert.equal(tidy('Miau 284,74 € im Dezember.'), 'Miau! 284,74 € im Dezember.');
  assert.equal(tidy('Mama war es. Mrrr'), 'Mama war es. Mrrr.');
  assert.equal(tidy('Mrrr, du schuldest nichts.'), 'Mrrr, du schuldest nichts.');
  assert.equal(tidy('Schnurr!'), 'Schnurr!');
});
