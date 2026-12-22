// Tests für die Rechenlogik. Ausführen mit:  node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocate, roundToTotal, splitExpense, splitByItems, balances, settleUp, dueRecurrences, addMonths,
} from '../js/money.js';

const sum = (o) => Object.values(o).reduce((s, v) => s + v, 0);

test('allocate verteilt centgenau', () => {
  assert.deepEqual(allocate(1000, { a: 1, b: 1, c: 1 }), { a: 334, b: 333, c: 333 });
  assert.equal(sum(allocate(9999, { a: 2, b: 1, c: 1, d: 1 })), 9999);
  assert.equal(allocate(100, { a: 0 }), null);
});

test('roundToTotal behält die Summe bei', () => {
  const r = roundToTotal({ a: 306.8, b: 153.4, c: 153.4, d: 153.4 }, 767);
  assert.equal(sum(r), 767);
  assert.equal(r.a, 307);
});

test('gleichmäßig aufteilen', () => {
  const { shares } = splitExpense(4000, 'equal', { mama: 1, papa: 1, lena: 1, jonas: 1 });
  assert.deepEqual(shares, { mama: 1000, papa: 1000, lena: 1000, jonas: 1000 });
});

test('nach Anteilen: Mama 2, alle anderen 1', () => {
  const { shares } = splitExpense(4000, 'shares', { mama: 2, papa: 1, lena: 1, jonas: 1 });
  assert.deepEqual(shares, { mama: 1600, papa: 800, lena: 800, jonas: 800 });
});

test('feste Beträge müssen aufgehen', () => {
  assert.match(splitExpense(1000, 'exact', { a: 400, b: 500 }).error, /fehlen/);
  assert.match(splitExpense(1000, 'exact', { a: 600, b: 500 }).error, /zu viel/);
  assert.deepEqual(splitExpense(1000, 'exact', { a: 400, b: 600 }).shares, { a: 400, b: 600 });
});

test('Prozent müssen 100 ergeben', () => {
  assert.match(splitExpense(1000, 'percent', { a: 50, b: 40 }).error, /100/);
  assert.deepEqual(splitExpense(1000, 'percent', { a: 70, b: 30 }).shares, { a: 700, b: 300 });
});

test('kein Betrag, keine Person', () => {
  assert.ok(splitExpense(0, 'equal', { a: 1 }).error);
  assert.ok(splitExpense(100, 'equal', {}).error);
});

test('Artikel: einzeln zugeordnet und gemeinsam nach Anteilen', () => {
  const items = [
    { price: 1000, on: true, who: ['lena'] },
    { price: 3000, on: true, who: [] },
  ];
  const { shares } = splitByItems(4000, items, { mama: 2, papa: 1, lena: 1, jonas: 1 }, 'mama');
  assert.deepEqual(shares, { lena: 1600, mama: 1200, papa: 600, jonas: 600 });
});

test('Artikel ausgeschlossen: Zahler trägt ihn selbst', () => {
  const items = [
    { price: 1000, on: true, who: ['lena'] },
    { price: 3000, on: false, who: [] },
  ];
  const { shares } = splitByItems(4000, items, { mama: 1, lena: 1 }, 'mama');
  assert.deepEqual(shares, { lena: 1000, mama: 3000 });
});

test('Artikel: Rabatt wird anteilig verteilt, Summe stimmt', () => {
  const items = [{ price: 119, on: true, who: [] }, { price: 249, on: true, who: [] }, { price: 179, on: true, who: [] }, { price: 195, on: true, who: [] }, { price: 25, on: true, who: [] }];
  const r = splitByItems(700, items, { a: 2, b: 1, c: 1, d: 1 }, 'a');
  assert.equal(sum(r.shares), 700);
  assert.equal(r.diff, -67);
});

test('Salden und Ausgleich', () => {
  const expenses = [
    { paidBy: 'papa', amount: 9000, shares: { mama: 3000, papa: 3000, lena: 3000 } },
    { paidBy: 'mama', amount: 3000, shares: { mama: 1000, papa: 1000, lena: 1000 } },
  ];
  const payments = [{ from: 'lena', to: 'papa', amount: 1000 }];
  const net = balances(expenses, payments, ['mama', 'papa', 'lena', 'jonas']);
  assert.deepEqual(net, { mama: -1000, papa: 4000, lena: -3000, jonas: 0 });
  assert.equal(sum(net), 0);
  assert.deepEqual(settleUp(net), [
    { from: 'lena', to: 'papa', amount: 3000 },
    { from: 'mama', to: 'papa', amount: 1000 },
  ]);
});

test('Daueraufträge: monatlich bis heute, Monatsende und Ausnahmen', () => {
  const tmpl = { id: 'miete', title: 'Miete', amount: 90000, date: '2026-09-31'.replace('31', '30'), repeat: 'monthly', paidBy: 'papa', shares: { papa: 90000 }, skip: ['2026-11'] };
  const due = dueRecurrences([tmpl, { id: 'miete~2026-10', date: '2026-10-30' }], '2026-12-22');
  assert.deepEqual(due.map((d) => d.id), []); // Dezember-Termin (30.) liegt noch in der Zukunft
  const due2 = dueRecurrences([tmpl], '2027-02-28');
  assert.deepEqual(due2.map((d) => [d.id, d.doc.date]), [
    ['miete~2026-10', '2026-10-30'], ['miete~2026-12', '2026-12-30'], ['miete~2027-01', '2027-01-30'], ['miete~2027-02', '2027-02-28'],
  ]);
  assert.equal(due2[0].doc.fromRepeat, 'miete');
  assert.equal(due2[0].doc.repeat, undefined);
});

test('addMonths über Jahresgrenzen', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(addMonths('2026-03', -14), '2025-01');
});
