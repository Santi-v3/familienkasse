import test from 'node:test';
import assert from 'node:assert/strict';
import { audience, settled, startsNew, threadOf, unreadThreads } from '../js/thread.js';

const c = (id, expense, by, minute, text = 'Hallo') => ({ id, expense, by, text, createdAt: `2026-12-24T10:${String(minute).padStart(2, '0')}:00.000Z` });
const ids = (list) => list.map((x) => x.id);

test('Unterhaltung: nur die eigene Ausgabe, älteste zuerst, Kaputtes fehlt', () => {
  const list = [c('b', 'rewe', 'papa', 5), c('a', 'rewe', 'mama', 1), c('x', 'edeka', 'mama', 0), c('leer', 'rewe', 'mama', 2, ''), { id: 'k', expense: 'rewe', text: 'ohne Absender' }];
  assert.deepEqual(ids(threadOf(list, 'rewe')), ['a', 'b']);
  assert.deepEqual(threadOf(list, 'gibt-es-nicht'), []);
});

test('Ungelesen: nur von anderen, noch nicht gesehen und nur zu Ausgaben, die es gibt', () => {
  const list = [c('1', 'rewe', 'mama', 1), c('2', 'rewe', 'ich', 2), c('3', 'rewe', 'papa', 3), c('4', 'edeka', 'mama', 9), c('5', 'weg', 'mama', 10)];
  const o = { me: 'ich', exists: (id) => id !== 'weg' };
  const open = unreadThreads(list, { ...o, seen: new Set(['1']) });
  assert.deepEqual(open.map((t) => [t.expense, ids(t.list)]), [['edeka', ['4']], ['rewe', ['3']]]); // neueste Unterhaltung zuerst
  assert.deepEqual(unreadThreads(list, { ...o, seen: new Set(['1', '3', '4']) }), []);
});

test('Ungelesen: Kommt eine Nachricht verspätet aus dem Funkloch, ist sie trotzdem neu', () => {
  const late = [c('spaet', 'rewe', 'mama', 1), c('gelesen', 'rewe', 'papa', 30)];
  assert.deepEqual(ids(unreadThreads(late, { me: 'ich', exists: () => true, seen: new Set(['gelesen']) })[0].list), ['spaet']);
});

test('Zum ersten Mal auf dem Gerät: Altes und Beantwortetes ist gelesen, Frisches nicht', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const at = (id, expense, by, createdAt) => ({ id, expense, by, text: 'x', createdAt });
  const list = [at('alt', 'rewe', 'mama', '2026-12-10T12:00:00Z'), at('frisch', 'rewe', 'mama', '2026-12-23T12:00:00Z'),
    at('beantwortet', 'aldi', 'papa', '2026-12-22T12:00:00Z'), at('meine', 'aldi', 'ich', '2026-12-22T13:00:00Z'), at('danach', 'aldi', 'papa', '2026-12-22T14:00:00Z')];
  assert.deepEqual(settled(list, 'ich', now), ['alt', 'beantwortet']);
  assert.deepEqual(settled([], 'ich', now), []);
});

test('Bescheid bekommen Beteiligte und wer mitgeschrieben hat, nie man selbst', () => {
  const expense = { paidBy: 'mama', shares: { ich: 500, papa: 500, lena: 0 } };
  assert.deepEqual(audience(expense, [], 'ich').sort(), ['mama', 'papa']);
  assert.deepEqual(audience(expense, [c('1', 'rewe', 'lena', 1), c('2', 'rewe', 'ich', 2)], 'ich').sort(), ['lena', 'mama', 'papa']);
});

test('Name und Uhrzeit nur bei neuer Person oder nach einer Pause', () => {
  assert.equal(startsNew(c('1', 'r', 'mama', 0)), true);
  assert.equal(startsNew(c('2', 'r', 'mama', 5), c('1', 'r', 'mama', 0)), false);
  assert.equal(startsNew(c('2', 'r', 'papa', 1), c('1', 'r', 'mama', 0)), true);
  assert.equal(startsNew(c('2', 'r', 'mama', 11), c('1', 'r', 'mama', 0)), true);
});
