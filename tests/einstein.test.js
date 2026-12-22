import test from 'node:test';
import assert from 'node:assert/strict';
import { about, greeting, tellOverview, tellStats } from '../js/einstein.js';

const names = { food: 'Lebensmittel', out: 'Restaurant' };
const e = (date, amount, cat = 'food') => ({ date, amount, cat });
const tell = (expenses, o = {}) => tellStats({ expenses, period: 'month', at: '2026-12', today: '2026-12-10', value: (x) => x.amount, categoryName: (id) => names[id], ...o });

test('Beträge: große gerundet, kleine genau', () => {
  assert.equal(about(123456), '1.235 €');
  assert.equal(about(-1250), '12,50 €');
});

test('laufender Monat wird nur mit denselben Tagen des Vormonats verglichen', () => {
  const t = tell([e('2026-12-05', 10000), e('2026-11-05', 20000), e('2026-11-25', 90000)]);
  assert.equal(t.pose, 'froh');
  assert.match(t.text, /^Bis heute sind es 100 €\. Das sind 100 € weniger als bis zum 10\. November\. Schnurr!/);
});

test('teurer: nennt die Kategorie, die am stärksten gestiegen ist', () => {
  const t = tell([e('2026-12-02', 30000), e('2026-12-03', 15000, 'out'), e('2026-11-02', 29000), e('2026-11-03', 2000, 'out')]);
  assert.equal(t.pose, 'streng');
  assert.match(t.text, /140 € mehr/);
  assert.match(t.text, /Vor allem „Restaurant“ ist gestiegen, um 130 €\.$/);
});

test('abgeschlossener Monat: ganzer Vormonat; kleine Unterschiede sind gleich', () => {
  const t = tell([e('2026-10-05', 50000), e('2026-11-25', 50400)], { at: '2026-11' });
  assert.match(t.text, /^Im November waren es 504 €\. Das ist etwa so viel wie im Oktober\. Alles davon war „Lebensmittel“\.$/);
});

test('Jahr: Schnitt und teuerster Monat; leer: kein Absturz', () => {
  const list = [e('2026-01-05', 10000), e('2026-02-05', 30000, 'out')];
  assert.equal(tell(list, { period: 'year' }).text, '2026 sind es 400 €, im Schnitt 200 € pro Monat. Am teuersten war der Februar mit 300 €. Am meisten ging für „Restaurant“ weg: 300 €.');
  assert.match(tell([], { period: 'all' }).text, /nichts eingetragen/);
});

test('nur der Anteil einer Person zählt', () => {
  const t = tell([{ ...e('2026-12-01', 10000), shares: { a: 2500 } }], { value: (x) => x.shares?.a || 0 });
  assert.match(t.text, /^Bis heute sind es 25 €/);
});

test('Übersicht: das Wichtigste zuerst', () => {
  const base = { name: 'Lena', hour: 9, today: '2026-12-10', people: 3, entries: [{ date: '2026-12-09' }], owe: [], get: [], stats: { pose: 'cool', text: 'Bis heute sind es 5 €.' } };
  assert.equal(tellOverview(base).text, 'Guten Morgen, Lena! Alles ausgeglichen. Bis heute sind es 5 €.');
  assert.match(tellOverview({ ...base, people: 1 }).text, /Lade zuerst die anderen ein/);
  assert.match(tellOverview({ ...base, entries: [] }).text, /erste Ausgabe/);
  assert.match(tellOverview({ ...base, entries: [{ date: '2026-11-20' }] }).text, /Seit 20 Tagen/);
  assert.match(tellOverview({ ...base, owe: [{ name: 'Mama', amount: 2000 }], get: [] }).text, /Du schuldest Mama noch 20 €/);
  const both = tellOverview({ ...base, owe: [{ name: 'Papa', amount: 17000 }], get: [{ name: 'Mama', amount: 142000 }] });
  assert.equal(both.pose, 'cool');
  assert.match(both.text, /Mama schuldet dir noch 1\.420 €, und du schuldest Papa 170 €\. Unterm Strich bekommst du 1\.250 €\./);
  assert.match(tellOverview({ ...base, get: [{ name: 'Papa', amount: 500 }, { name: 'Mama', amount: 700 }] }).text, /2 Leute schulden dir noch 12,00 €/);
  assert.equal(greeting(23), 'Guten Abend');
});
