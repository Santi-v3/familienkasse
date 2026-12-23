import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, dateIn, dueRecurrences, peopleIn, planEdit, planDelete, planEnd, templates, upcoming } from '../js/series.js';

const rent = (extra = {}) => ({ id: 'miete', title: 'Miete', amount: 90000, date: '2026-07-31', repeat: 'monthly', paidBy: 'papa', shares: { papa: 90000 }, ...extra });
/** Änderungen auf eine Liste anwenden, wie es die Datenbank tut. */
const apply = (list, changes) => {
  const map = new Map(list.map((x) => [x.id, x]));
  for (const { id, doc } of changes) { if (doc) map.set(id, { ...doc, id }); else map.delete(id); }
  return [...map.values()];
};
const upTo = (list, today) => apply(list, dueRecurrences(list, today));
const amounts = (list) => Object.fromEntries(list.filter((x) => !x.hidden).map((x) => [x.date.slice(0, 7), x.amount]).sort());

test('addMonths und dateIn über Grenzen hinweg', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(addMonths('2026-03', -14), '2025-01');
  assert.equal(dateIn('2027-02', 31), '2027-02-28');
});

test('monatlich bis heute, am Monatsende gekürzt, nichts doppelt', () => {
  const list = upTo([rent()], '2026-10-30');
  assert.deepEqual(list.map((x) => x.date), ['2026-07-31', '2026-08-31', '2026-09-30']);
  assert.deepEqual(dueRecurrences(list, '2026-10-30'), []);
});

test('Erhöhung ab Oktober ändert die Vergangenheit nicht', () => {
  let list = upTo([rent()], '2026-11-30');
  const oct = list.find((x) => x.id === 'miete~2026-10');
  const { id, ...doc } = oct;
  list = apply(list, planEdit(list, id, { ...doc, amount: 95000 }, 'future'));
  list = upTo(list, '2027-01-31');
  assert.deepEqual(amounts(list), { '2026-07': 90000, '2026-08': 90000, '2026-09': 90000, '2026-10': 95000, '2026-11': 95000, '2026-12': 95000, '2027-01': 95000 });
});

test('Änderung nur für einen Monat, auch beim allerersten', () => {
  let list = [rent()];
  const { id, ...doc } = list[0];
  list = apply(list, planEdit(list, id, { ...doc, amount: 1 }, 'one'));
  list = upTo(list, '2026-09-30');
  assert.deepEqual(amounts(list), { '2026-07': 1, '2026-08': 90000, '2026-09': 90000 });
});

test('Datum der Vorlage in einen anderen Monat verschoben: kein doppelter Monat', () => {
  let list = upTo([rent()], '2026-09-30');
  const { id, ...doc } = list[0];
  list = apply(list, planEdit(list, id, { ...doc, date: '2026-06-29' }, 'one'));
  assert.deepEqual(dueRecurrences(list, '2026-09-30'), []);
});

test('einen Monat löschen: kommt nicht wieder, Serie läuft weiter', () => {
  let list = upTo([rent()], '2026-09-30');
  list = apply(list, planDelete(list, 'miete~2026-08', 'one'));
  list = apply(list, planDelete(list, 'miete', 'one')); // auch der erste
  list = upTo(list, '2026-10-31');
  assert.deepEqual(amounts(list), { '2026-09': 90000, '2026-10': 90000 });
});

test('diesen und alle künftigen löschen', () => {
  let list = upTo([rent()], '2026-11-30');
  list = apply(list, planDelete(list, 'miete~2026-10', 'future'));
  list = upTo(list, '2027-03-31');
  assert.deepEqual(Object.keys(amounts(list)), ['2026-07', '2026-08', '2026-09']);
});

test('mit Enddatum: der letzte Monat zählt noch, danach nichts', () => {
  const list = upTo([rent({ until: '2026-09' })], '2027-03-31');
  assert.deepEqual(Object.keys(amounts(list)), ['2026-07', '2026-08', '2026-09']);
});

test('beenden: Vorhandenes bleibt', () => {
  let list = upTo([rent()], '2026-09-30');
  list = apply(list, planEnd(list, 'miete'));
  list = upTo(list, '2027-03-31');
  assert.deepEqual(Object.keys(amounts(list)), ['2026-07', '2026-08', '2026-09']);
  assert.equal(templates(list).length, 1);
});

test('Laufende Serien und ihre Personen: Es zählt, was im nächsten Monat gilt', () => {
  const list = [
    { id: 'miete', repeat: 'monthly', date: '2026-01-01', title: 'Miete', paidBy: 'papa', shares: { mama: 1, papa: 1, emil: 0 },
      versions: [{ from: '2026-03', day: 5, fields: { title: 'Miete', paidBy: 'mama', shares: { mama: 2 } } }] },
    { id: 'alt', repeat: 'monthly', date: '2026-01-01', until: '2026-02', paidBy: 'papa', shares: { papa: 1 } },
    { id: 'miete~2026-02', fromRepeat: 'miete', date: '2026-02-01', paidBy: 'papa', shares: { papa: 1 } },
  ];
  assert.deepEqual(upcoming(list, '2026-01').map((x) => [x.t.id, x.day, peopleIn(x.fields)]), [['miete', 1, ['papa', 'mama']], ['alt', 1, ['papa']]]);
  assert.deepEqual(upcoming(list, '2026-02').map((x) => [x.t.id, x.day, peopleIn(x.fields)]), [['miete', 5, ['mama']]]);
  assert.deepEqual(peopleIn({ from: 'emil', to: 'mama' }), ['emil', 'mama']);
});
