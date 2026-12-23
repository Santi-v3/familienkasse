import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balances, splitExpense, statement } from '../js/money.js';
import { dueUntil, LAST_DAY, openIn, settledUntil, settlementPayments } from '../js/settle.js';

const IDS = ['mama', 'papa', 'jonas'];
const cost = (paidBy, amount, date, parts = { mama: 2, papa: 1, jonas: 1 }) => ({ paidBy, amount, date, shares: splitExpense(amount, 'shares', parts).shares });
const pay = (from, to, amount, date, more = {}) => ({ from, to, amount, date, ...more });
/** Zeitraum begleichen: gibt die Zahlungen samt den neuen zurück. */
const settle = (expenses, payments, o, today) => [...payments, ...settlementPayments(openIn(expenses, payments, o), { note: '', today, now: today, uid: 'u', payments }).map(({ id, doc }) => ({ id, ...doc }))];
const zero = (net) => Object.values(net).every((v) => v === 0);

test('Oktober erst im November bezahlt: November fängt trotzdem bei null an', () => {
  for (const simplify of [false, true]) {
    const expenses = [cost('mama', 8437, '2026-10-03'), cost('papa', 6128, '2026-10-10'), cost('jonas', 4260, '2026-10-24'), cost('mama', 10255, '2026-11-01')];
    const paid = settle(expenses, [], { to: '2026-10-31', simplify }, '2026-11-02');
    assert.equal(settledUntil(expenses, paid), '2026-10-31');
    for (const id of IDS) {
      assert.equal(statement(expenses, paid, id, '2026-10').closing, 0);
      assert.equal(statement(expenses, paid, id, '2026-11').opening, 0);
    }
    const november = [cost('mama', 10255, '2026-11-01')];
    assert.deepEqual(openIn(expenses, paid, { simplify }).transfers, openIn(november, [], { simplify }).transfers);
    assert.deepEqual(openIn(expenses, paid, { to: '2026-10-31', simplify }).transfers, []);
  }
});

test('Schulden im Kreis tauchen nach dem Begleichen nicht wieder auf, auch wenn die Gruppe umstellt', () => {
  const expenses = [cost('mama', 3000, '2026-10-01', { papa: 1 }), cost('papa', 2000, '2026-10-02', { jonas: 1 }), cost('jonas', 1000, '2026-10-03', { mama: 1 })];
  const paid = settle(expenses, [], { to: '2026-10-31', simplify: true }, '2026-11-01');
  assert.deepEqual(openIn(expenses, paid, { simplify: false }).transfers, []);
});

test('Nur ein Zeitraum: der Rest bleibt offen, Überschneidungen werden nicht doppelt gezahlt', () => {
  const expenses = [cost('mama', 1200, '2026-10-05'), cost('mama', 2400, '2026-10-15'), cost('mama', 3600, '2026-10-25')];
  const paid = settle(expenses, [], { from: '2026-10-10', to: '2026-10-20' }, '2026-10-21');
  assert.deepEqual(paid.map((p) => [p.from, p.amount]), [['papa', 600], ['jonas', 600]]);
  const open = (o) => openIn(expenses, paid, o).transfers.map((t) => t.amount);
  assert.deepEqual(open({ from: '2026-10-10', to: '2026-10-20' }), []);
  assert.deepEqual(open({ from: '2026-10-12', to: '2026-10-16' }), [], 'mitten im beglichenen Zeitraum');
  assert.deepEqual(open({ from: '2026-10-15', to: '2026-10-31' }), [900, 900], 'nur der 25. ist noch offen');
  assert.deepEqual(open({ to: '2026-10-31' }), [1200, 1200]);
  assert.deepEqual(openIn(expenses, paid, { from: '2026-10-15', to: '2026-10-31' }).from, '2026-10-10');
});

test('Nachgetragenes und Geändertes ist wieder offen und bekommt eine eigene Zahlung', () => {
  const expenses = [cost('mama', 1200, '2026-10-05')];
  let paid = settle(expenses, [], { to: '2026-10-31' }, '2026-11-01');
  expenses.push(cost('mama', 400, '2026-10-30'));
  assert.equal(settledUntil(expenses, paid), '');
  assert.deepEqual(openIn(expenses, paid, { to: '2026-10-31' }).transfers.map((t) => t.amount), [100, 100]);
  paid = settle(expenses, paid, { to: '2026-10-31' }, '2026-11-05');
  assert.equal(new Set(paid.map((p) => p.id)).size, 4);
  assert.equal(settledUntil(expenses, paid), '2026-10-31');
});

test('Zwei tippen gleichzeitig: dieselben Kennungen; Kennung passt in die Datenbank', () => {
  const long = (n) => `m-${n.repeat(36)}`;
  const o = { note: '', today: '2026-11-01', now: 'x', payments: [] };
  const plan = { from: '', to: '2026-10-31', transfers: [{ from: long('a'), to: long('b'), amount: 5 }] };
  const [a] = settlementPayments(plan, { ...o, uid: '1' });
  const [b] = settlementPayments(plan, { ...o, uid: '2' });
  assert.equal(a.id, b.id);
  assert.ok(a.id.length <= 100 && a.id.endsWith('~0'));
});

test('Zwischendurch Geld gegeben zählt mit, zu viel Gezahltes dreht die Richtung um', () => {
  const expenses = [cost('mama', 4000, '2026-10-05')];
  assert.deepEqual(openIn(expenses, [pay('jonas', 'mama', 400, '2026-10-20')], { to: '2026-10-31' }).transfers, [{ from: 'papa', to: 'mama', amount: 1000 }, { from: 'jonas', to: 'mama', amount: 600 }]);
  assert.deepEqual(openIn(expenses, [pay('jonas', 'mama', 5000, '2026-10-20')], { to: '2026-10-31' }).transfers[0], { from: 'mama', to: 'jonas', amount: 4000 });
});

test('Im Dezember ohne Abrechnung bezahlt: November gilt als erledigt, wird aber nie ins Minus gedreht', () => {
  const expenses = [cost('mama', 4000, '2026-11-05'), cost('mama', 800, '2026-12-03')];
  for (const simplify of [false, true]) {
    const open = (paid, o) => openIn(expenses, paid, { simplify, ...o }).transfers.map((t) => `${t.from} ${t.amount}`);
    const november = { to: '2026-11-30' };
    const jonas = [pay('jonas', 'mama', 1000, '2026-12-02')];
    assert.deepEqual(open(jonas, november), ['papa 1000']);
    assert.deepEqual(open(jonas, { from: '2026-12-01', to: '2026-12-31' }), ['papa 200', 'jonas 200'], 'die Zahlung gehört zum November');
    assert.deepEqual(open(jonas, {}), ['papa 1200', 'jonas 200']);
    assert.deepEqual(open([pay('jonas', 'mama', 5000, '2026-12-02'), pay('papa', 'mama', 400, '2026-12-02')], november), ['papa 600']);
    // Kindergeld ist keine Rückzahlung
    assert.deepEqual(open([pay('jonas', 'mama', 1000, '2026-12-02', { kind: 'income' })], november), ['papa 1000', 'jonas 1000']);
    // Rest begleichen, danach ist Schluss
    const paid = settle(expenses, jonas, { ...november, simplify }, '2026-12-04');
    assert.deepEqual(open(paid, november), []);
    assert.deepEqual(open(paid, {}), ['papa 200', 'jonas 200']);
  }
});

test('Ein Jahr lang jeden Monat begleichen: immer null, Summen gehen auf', () => {
  let seed = 7;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (const simplify of [false, true]) {
    const expenses = []; let paid = [];
    for (let m = 1; m <= 12; m++) {
      const month = `2026-${String(m).padStart(2, '0')}`;
      for (let i = 0; i < 12; i++) expenses.push(cost(IDS[random(3)], 100 + random(12000), `${month}-${String(1 + random(28)).padStart(2, '0')}`, { mama: 1 + random(3), papa: random(2), jonas: 1 }));
      if (random(2)) paid.push(pay('jonas', 'mama', 100 + random(3000), `${month}-15`));
      const end = `${month}-${[31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]}`;
      paid = settle(expenses, paid, { to: end, simplify }, `${month}-28`);
      assert.ok(zero(balances(expenses, paid)), month);
      assert.equal(settledUntil(expenses, paid), end);
      for (const id of IDS) assert.equal(statement(expenses, paid, id, month).opening, 0);
    }
  }
});

test('Abrechnungstag: bis wohin ist zu begleichen?', () => {
  assert.equal(dueUntil(1, '2026-11-01'), '2026-10-31');
  assert.equal(dueUntil(5, '2026-11-04'), '2026-09-30');
  assert.equal(dueUntil(5, '2026-11-05'), '2026-10-31');
  assert.equal(dueUntil(5, '2027-01-05'), '2026-12-31');
  assert.equal(dueUntil(LAST_DAY, '2026-11-30'), '2026-11-30');
  assert.equal(dueUntil(LAST_DAY, '2026-11-29'), '2026-10-31');
  assert.equal(dueUntil(LAST_DAY, '2027-02-28'), '2027-02-28');
});
