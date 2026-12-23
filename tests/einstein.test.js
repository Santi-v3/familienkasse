import test from 'node:test';
import assert from 'node:assert/strict';
import { about, greeting, findNews, remember, SAYINGS, talker, tellFacts, tellOverview, tellStats, when } from '../js/einstein.js';

const names = { food: 'Lebensmittel', out: 'Restaurant' };
const e = (date, amount, cat = 'food') => ({ date, amount, cat });
const tell = (expenses, o = {}) => tellStats({ expenses, period: 'month', at: '2026-12', today: '2026-12-10', value: (x) => x.amount, categoryName: (id) => names[id], ...o });

test('Beträge: große gerundet, kleine genau', () => {
  assert.equal(about(123456), '1.235 €');
  assert.equal(about(-1250), '12,50 €');
});

test('laufender Monat wird nur mit denselben Tagen des Vormonats verglichen', () => {
  const t = tell([e('2026-12-05', 10000), e('2026-11-05', 20000), e('2026-11-25', 90000)]);
  assert.match(t, /^Bis heute sind es 100 €\. Das sind 100 € weniger als bis zum 10\. November\. Schnurr!/);
});

test('teurer: nennt die Kategorie, die am stärksten gestiegen ist', () => {
  const t = tell([e('2026-12-02', 30000), e('2026-12-03', 15000, 'out'), e('2026-11-02', 29000), e('2026-11-03', 2000, 'out')]);
  assert.match(t, /140 € mehr/);
  assert.match(t, /Vor allem „Restaurant“ ist gestiegen, um 130 €\.$/);
});

test('abgeschlossener Monat: ganzer Vormonat; kleine Unterschiede sind gleich', () => {
  const t = tell([e('2026-10-05', 50000), e('2026-11-25', 50400)], { at: '2026-11' });
  assert.match(t, /^Im November waren es 504 €\. Das ist etwa so viel wie im Oktober\. Alles davon war „Lebensmittel“\.$/);
});

test('Jahr: Schnitt und teuerster Monat; leer: kein Absturz', () => {
  const list = [e('2026-01-05', 10000), e('2026-02-05', 30000, 'out')];
  assert.equal(tell(list, { period: 'year' }), '2026 sind es 400 €, im Schnitt 200 € pro Monat. Am teuersten war der Februar mit 300 €. Am meisten ging für „Restaurant“ weg: 300 €.');
  assert.match(tell([], { period: 'all' }), /nichts eingetragen/);
});

test('nur der Anteil einer Person zählt', () => {
  const t = tell([{ ...e('2026-12-01', 10000), shares: { a: 2500 } }], { value: (x) => x.shares?.a || 0 });
  assert.match(t, /^Bis heute sind es 25 €/);
});

test('Übersicht: das Wichtigste zuerst', () => {
  const base = { name: 'Lena', hour: 9, today: '2026-12-10', people: 3, entries: [{ date: '2026-12-09' }], owe: [], get: [], stats: 'Bis heute sind es 5 €.' };
  assert.equal(tellOverview(base), 'Guten Morgen, Lena! Alles ausgeglichen. Bis heute sind es 5 €.');
  assert.match(tellOverview({ ...base, people: 1 }), /Lade zuerst im Tab „Gruppe“ die anderen ein/);
  assert.match(tellOverview({ ...base, entries: [] }), /erste Ausgabe/);
  assert.match(tellOverview({ ...base, entries: [{ date: '2026-11-20' }] }), /Seit 20 Tagen/);
  assert.match(tellOverview({ ...base, owe: [{ name: 'Mama', amount: 2000 }], get: [] }), /Du schuldest Mama noch 20,00 €/);
  const both = tellOverview({ ...base, owe: [{ name: 'Papa', amount: 17000 }], get: [{ name: 'Mama', amount: 142000 }] });
  assert.match(both, /Mama schuldet dir noch 1\.420,00 €, und du schuldest Papa 170,00 €\. Unterm Strich bekommst du 1\.250,00 €\./);
  assert.match(tellOverview({ ...base, get: [{ name: 'Papa', amount: 500 }, { name: 'Mama', amount: 700 }] }), /2 Leute schulden dir noch zusammen 12,00 €/);
  assert.equal(greeting(23), 'Guten Abend');
});

test('Neuigkeiten: Einträge anderer sind neu, eigene nicht; geändert und gelöscht zählen mit', () => {
  const x = (id, by, updatedAt = '1', updatedBy = by) => ({ id, createdBy: by, updatedAt, updatedBy });
  const note = remember([x('a', 'ich'), x('b', 'mama'), x('weg', 'mama'), x('c', 'mama')], new Date(0));
  const news = findNews([x('a', 'ich', '2', 'mama'), x('b', 'mama', '2', 'ich'), x('c', 'mama'), x('neu', 'papa'), x('meins', 'ich'), x('miete', '')], note, 'ich');
  assert.deepEqual(news.added.map((e) => e.id), ['neu', 'miete']);
  assert.deepEqual(news.changed.map((e) => e.id), ['a']);
  assert.equal(news.removed, 1);
  assert.deepEqual(findNews([x('a', 'ich')], remember([x('a', 'ich')], new Date(0)), 'ich'), { added: [], changed: [], removed: 0 });
});

test('Zeitangabe in Worten', () => {
  const now = new Date(2026, 11, 22, 9, 0);
  assert.equal(when(new Date(2026, 11, 22, 8, 5), now), 'heute, 8:05 Uhr');
  assert.equal(when(new Date(2026, 11, 21, 23, 30), now), 'gestern, 23:30 Uhr');
  assert.equal(when(new Date(2026, 11, 18, 12), now), 'Freitag');
  assert.equal(when(new Date(2026, 10, 3, 12), now), '3. November');
});

test('Antippen: Spruch und Fakt im Wechsel, kein Spruch doppelt, bevor alle dran waren', () => {
  const next = talker();
  const said = Array.from({ length: SAYINGS.length * 2 }, () => next(['A', 'B']));
  assert.deepEqual(said.filter((_, i) => i % 2).slice(0, 4), ['A', 'B', 'A', 'B']);
  assert.equal(new Set(said.filter((_, i) => i % 2 === 0)).size, SAYINGS.length);
  const only = talker();
  const many = Array.from({ length: 200 }, () => only());
  assert.ok(many.every((s, i) => SAYINGS.includes(s) && s !== many[i - 1]));
});

test('Fakten stimmen und fehlen ohne Ausgaben', () => {
  const o = { today: '2026-12-10', memberName: (id) => id, categoryName: (id) => names[id] };
  assert.deepEqual(tellFacts({ ...o, expenses: [] }), []);
  const list = [{ ...e('2026-12-01', 30000), paidBy: 'Mama', title: 'Edeka' }, { ...e('2026-12-02', 15000, 'out'), paidBy: 'Papa', title: 'Pizza' }, { ...e('2027-01-01', 99900), paidBy: 'Papa', title: 'Zukunft' }];
  assert.deepEqual(tellFacts({ ...o, expenses: list }), [
    'Im Dezember hat Mama am meisten bezahlt: 300 €.',
    'Im Dezember habt ihr 450 € ausgegeben. Dafür gäbe es 300 Würstchen. Ich sag’s nur.',
    'Größte Ausgabe im Dezember: „Edeka“ für 300 €.',
    'Für „Lebensmittel“ ging im Dezember am meisten weg: 300 €.',
  ]);
});
