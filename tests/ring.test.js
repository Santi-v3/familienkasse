import test from 'node:test';
import assert from 'node:assert/strict';
import { arcs, fold, shareOf, shareSlices, slices } from '../js/ring.js';

const e = (paidBy, amount, cat = 'a') => ({ paidBy, amount, cat });

test('Teile: zusammengezählt, größte zuerst, leere fallen weg', () => {
  const list = [e('mama', 100), e('papa', 500), e('mama', 200), e('lena', 0)];
  assert.deepEqual(slices(list, (x) => x.paidBy), [{ id: 'papa', value: 500 }, { id: 'mama', value: 300 }]);
  assert.deepEqual(slices(list, (x) => x.paidBy, (x) => x.amount / 2)[0], { id: 'papa', value: 250 });
});

test('Zusammenfassen: Summe bleibt gleich, der Rest steht genau einmal hinten', () => {
  const parts = [['sonst', 900], ['a', 500], ['b', 400], ['c', 300], ['d', 200], ['e', 100]].map(([id, value]) => ({ id, value }));
  assert.deepEqual(fold(parts, 5, 'sonst').map((p) => [p.id, p.value]), [['a', 500], ['b', 400], ['c', 300], ['d', 200], ['sonst', 1000]]);
  assert.deepEqual(fold(parts.slice(1), 5, 'sonst').map((p) => p.id), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(fold([], 5, 'sonst'), []);
});

test('Kreis geht genau auf', () => {
  const [a, b] = arcs([{ id: 1, value: 300 }, { id: 2, value: 100 }]);
  assert.deepEqual([a.from, a.to, b.from, b.to], [0, 75, 75, 100]);
  assert.deepEqual(arcs([]), []);
});

test('Mehrere Personen: Anteile zählen zusammen und gehen je Person genau auf', () => {
  const entries = [
    { amount: 1000, paidBy: 'papa', shares: { mama: 333, papa: 333, emil: 334 } },
    { amount: 500, paidBy: 'mama', shares: { mama: 500 } },
    { amount: 700, paidBy: 'papa' }, // ohne Aufteilung
  ];
  assert.deepEqual(entries.map((e) => shareOf(e, ['mama', 'papa'])), [666, 500, 0]);
  const parts = shareSlices(entries, ['papa', 'mama', 'oma']);
  assert.deepEqual(parts, [{ id: 'mama', value: 833 }, { id: 'papa', value: 333 }]);
  assert.equal(parts.reduce((s, p) => s + p.value, 0), entries.reduce((s, e) => s + shareOf(e, ['papa', 'mama', 'oma']), 0));
});
