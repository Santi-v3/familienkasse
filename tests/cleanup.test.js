import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../supabase/functions/cleanup/index.ts';

/** Nachgebautes Supabase mit Gruppen und Fotos. */
function setup({ broken = false, secrets = [{ value: { key: 'geheim' } }] } = {}) {
  const hour = 3600e3;
  const db = {
    groups: [{ id: 'faellig', until: Date.now() - hour }, { id: 'wartet', until: Date.now() + hour }, { id: 'lebt', until: null }],
    files: [...Array.from({ length: 1203 }, (_, i) => `faellig/${String(i).padStart(5, '0')}.jpg`), 'wartet/1.jpg', 'lebt/1.jpg', 'konto/anna/ich.jpg'],
  };
  const profiles = ['faellig/00007.jpg', 'konto/anna/ich.jpg'];
  const isDue = (g, u) => g.until !== null && g.until < Date.parse(u.searchParams.get('delete_after').slice(3));
  const handler = createHandler({
    url: 'https://db', secret: 'sb_secret_x',
    fetch: async (address, { method, body }) => {
      const u = new URL(address); const o = body && JSON.parse(body); const json = (x) => new Response(JSON.stringify(x));
      if (u.pathname === '/rest/v1/app_secrets') return json(secrets);
      if (u.pathname === '/rest/v1/profiles') return json(profiles.filter((p) => p.startsWith(u.searchParams.get('photo').slice(5, -1))).map((photo) => ({ photo })));
      if (u.pathname === '/storage/v1/object/list/photos') return json(db.files.filter((f) => f.startsWith(`${o.prefix}/`)).slice(o.offset, o.offset + o.limit).map((f) => ({ name: f.split('/')[1] })));
      if (u.pathname === '/storage/v1/object/photos') { if (broken) return new Response('kaputt', { status: 500 }); db.files = db.files.filter((f) => !o.prefixes.includes(f)); return json([]); }
      if (method === 'DELETE') { db.groups = db.groups.filter((g) => !(g.id === u.searchParams.get('id').slice(3) && isDue(g, u))); return new Response(null, { status: 204 }); }
      return json(db.groups.filter((g) => isDue(g, u)).map(({ id }) => ({ id })));
    },
  });
  const go = async (key = 'geheim') => { const r = await handler(new Request('https://f', { method: 'POST', headers: key ? { 'x-cleanup-key': key } : {} })); return [r.status, await r.json()]; };
  return { db, go };
}

test('Aufräumen: nur fällige Gruppen, mit allen Fotos, benutztes Profilfoto bleibt', async () => {
  const { db, go } = setup();
  assert.deepEqual(await go(), [200, { deleted: 1 }]);
  assert.deepEqual(db.groups.map((g) => g.id), ['wartet', 'lebt']);
  assert.deepEqual(db.files, ['faellig/00007.jpg', 'wartet/1.jpg', 'lebt/1.jpg', 'konto/anna/ich.jpg']);
  assert.deepEqual(await go(), [200, { deleted: 0 }]);
});

test('Aufräumen: nur mit dem Schlüssel der Datenbank', async () => {
  const { db, go } = setup();
  for (const key of ['', 'falsch']) assert.equal((await go(key))[0], 401);
  assert.equal(db.groups.length, 3);
  assert.equal((await setup({ secrets: [] }).go('undefined'))[0], 401); // noch nicht eingerichtet
});

test('Aufräumen: Lassen sich die Fotos nicht löschen, bleibt die Gruppe für den nächsten Versuch', async () => {
  const { db, go } = setup({ broken: true });
  assert.equal((await go())[0], 500);
  assert.equal(db.groups.length, 3);
});
