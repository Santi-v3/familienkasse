import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, isOffline, withTimeout } from '../js/store.js';

/** Kleiner Server im Speicher; `mode`: online | offline | reject */
function setup(server = new Map(), saved = null) {
  const net = { mode: 'online', calls: 0 };
  const go = (fn) => async (...a) => { net.calls += 1; if (net.mode === 'offline') throw new TypeError('Load failed'); if (net.mode === 'reject') throw Object.assign(new Error('row-level security'), { code: '42501' }); return fn(...a); };
  const remote = {
    fetchAll: go(() => [...server].map(([k, d]) => [...k.split('/'), d])),
    write: go((c, id, d) => { server.set(`${c}/${id}`, d); }),
    create: go((c, id, d) => { if (!server.has(`${c}/${id}`)) server.set(`${c}/${id}`, d); }),
    remove: go((c, id) => { server.delete(`${c}/${id}`); }),
  };
  const box = { saved };
  const cache = { read: async () => box.saved, write: async (x) => { box.saved = JSON.parse(JSON.stringify(x)); } };
  const log = { status: '', errors: 0 };
  const store = createStore({ remote, cache, newId: () => 'neu', onStatus: (t) => { log.status = t; }, onError: () => { log.errors += 1; } });
  const seen = () => { let r; store.collection('expenses').onSnapshot((s) => { r = Object.fromEntries(s.docs.map((d) => [d.id, d.data().amount])); })(); return r; };
  return { store, net, server, box, log, seen };
}

test('offline eintragen, App schließen, später wird nachgereicht', async () => {
  const a = setup(new Map([['expenses/alt', { amount: 1 }]]));
  await a.store.start();
  a.net.mode = 'offline';
  await a.store.doc('expenses/bon').set({ amount: 5 });
  await a.store.doc('expenses/alt').delete();
  assert.match(a.log.status, /2 Änderungen/);
  assert.deepEqual(a.seen(), { bon: 5 });

  const b = setup(a.server, a.box.saved); // Neustart, noch offline
  b.net.mode = 'offline';
  await b.store.start(); await b.store.load();
  assert.deepEqual(b.seen(), { bon: 5 });
  b.net.mode = 'online';
  await b.store.load();
  assert.deepEqual([...b.server.keys()], ['expenses/bon']);
  assert.equal(b.store.pendingCount, 0);
  assert.equal(b.log.status, '');
});

test('abgelehnte Änderung wird zurückgenommen und gemeldet', async () => {
  const s = setup(new Map([['expenses/x', { amount: 1 }]]));
  await s.store.start();
  s.net.mode = 'reject';
  await assert.rejects(s.store.doc('expenses/x').set({ amount: 9 }));
  assert.deepEqual(s.seen(), { x: 1 });
  assert.equal(s.store.pendingCount, 0);
});

test('wartende Änderung wird abgelehnt: keine Endlosschleife', async () => {
  const s = setup();
  await s.store.start();
  s.net.mode = 'offline';
  await s.store.doc('expenses/x').set({ amount: 9 });
  s.net.mode = 'reject';
  await s.store.load();
  assert.equal(s.store.pendingCount, 0);
  assert.ok(s.log.errors >= 1);
  s.net.mode = 'online';
  await s.store.load();
  assert.deepEqual(s.seen(), {});
});

test('Zwischenspeicher zeigt sofort etwas und gilt nicht als frisch', async () => {
  const s = setup(new Map(), { docs: [['expenses', 'x', { amount: 3 }]], pending: [] });
  s.net.mode = 'offline';
  await s.store.start();
  assert.deepEqual(s.seen(), { x: 3 });
  assert.equal(s.store.isFresh(), false);
});

test('create überschreibt nie, was ein anderes Gerät schon geändert hat', async () => {
  const s = setup();
  await s.store.start();
  s.server.set('expenses/miete~2026-12', { amount: 95000 }); // anderes Gerät war schneller
  await s.store.doc('expenses/miete~2026-12').create({ amount: 90000 });
  await s.store.load();
  assert.deepEqual(s.seen(), { 'miete~2026-12': 95000 });
});

test('fremde Live-Änderung überschreibt keine wartende eigene', async () => {
  const s = setup();
  await s.store.start();
  s.net.mode = 'offline';
  await s.store.doc('expenses/x').set({ amount: 7 });
  s.store.apply('expenses', 'x', { amount: 1 });
  assert.deepEqual(s.seen(), { x: 7 });
});

test('Verbindungsfehler erkennen, auch die von Safari', async () => {
  for (const m of ['Load failed', 'Failed to fetch', 'NetworkError when attempting', 'timeout']) assert.ok(isOffline(new Error(m)), m);
  assert.ok(!isOffline({ code: '42501', message: 'new row violates row-level security policy', status: 403 }));
  await assert.rejects(withTimeout(new Promise(() => {}), 10), /timeout/);
});

test('Was während eines Abgleichs gesichert wird, verschwindet danach nicht', async () => {
  const s = setup(new Map([['expenses/alt', { amount: 1 }], ['expenses/weg', { amount: 2 }]]));
  await s.store.start();
  const loading = s.store.load(); // die Antwort ist schon unterwegs und kennt die Änderungen nicht
  s.store.apply('expenses', 'live', { amount: 7 });
  await s.store.doc('expenses/neu').set({ amount: 5 });
  await s.store.doc('expenses/weg').delete();
  await loading;
  assert.deepEqual(s.seen(), { alt: 1, live: 7, neu: 5 });
});
