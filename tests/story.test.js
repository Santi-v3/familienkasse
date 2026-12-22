import test from 'node:test';
import assert from 'node:assert/strict';
import { arcs, course, slices } from '../js/story.js';

const e = (paidBy, amount, date = '2026-12-05', cat = 'a') => ({ paidBy, amount, date, cat });

test('Teile: zusammengezählt, größte zuerst, der Rest wird gebündelt', () => {
  const list = [e('mama', 100), e('papa', 500), e('mama', 200)];
  assert.deepEqual(slices(list, (x) => x.paidBy), [{ id: 'papa', value: 500 }, { id: 'mama', value: 300 }]);
  const many = ['a', 'b', 'c', 'd', 'e', 'f'].map((c, i) => e('x', 600 - i * 100, '2026-12-05', c));
  const top = slices(many, (x) => x.cat, 5, 'sonst');
  assert.deepEqual(top.map((p) => p.id), ['a', 'b', 'c', 'd', 'sonst']);
  assert.equal(top.at(-1).value, 300);
  assert.equal(top.reduce((s, p) => s + p.value, 0), 2100);
});

test('„Sonstiges“ gibt es nie doppelt und steht immer hinten', () => {
  const list = [e('x', 900, '2026-12-05', 'sonst'), ...['a', 'b', 'c', 'd', 'e'].map((c) => e('x', 100, '2026-12-05', c))];
  assert.deepEqual(slices(list, (x) => x.cat, 5, 'sonst').map((p) => [p.id, p.value]), [['a', 100], ['b', 100], ['c', 100], ['d', 100], ['sonst', 1000]]);
});

test('Kreis geht genau auf', () => {
  const [a, b] = arcs([{ id: 1, value: 300 }, { id: 2, value: 100 }]);
  assert.deepEqual([a.from, a.to, b.from, b.to], [0, 75, 75, 100]);
  assert.deepEqual(arcs([]), []);
});

test('Verlauf: sechs Monate, auch über den Jahreswechsel und mit leeren Monaten', () => {
  const months = course([e('mama', 100, '2026-11-05'), e('papa', 50, '2027-01-02')], '2027-01');
  assert.deepEqual(months.map((m) => [m.month, m.total]), [['2026-08', 0], ['2026-09', 0], ['2026-10', 0], ['2026-11', 100], ['2026-12', 0], ['2027-01', 50]]);
});
