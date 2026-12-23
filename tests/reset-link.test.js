import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../supabase/functions/reset-link/index.ts';

/** Nachgebautes Supabase: „chef“ ist Admin, „kind“ nicht. */
function setup() {
  const made = [];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
  const handler = createHandler({
    url: 'https://db', secret: 'sb_secret_x',
    fetch: async (url, init = {}) => {
      if (url.endsWith('/auth/v1/user')) { const [, who] = /^Bearer (chef|kind)$/.exec(init.headers.Authorization) || []; return who ? json({ id: who }) : json({}, 401); }
      if (url.includes('/rest/v1/admins')) return json(url.includes('user_id=eq.chef&') ? [{ user_id: 'chef' }] : []);
      const { type, email } = JSON.parse(init.body);
      made.push([type, email]);
      return email === 'oma@t.de' ? json({ hashed_token: 'abc123' }) : json({ msg: 'User not found' }, 404);
    },
  });
  const ask = async (who, body) => { const r = await handler(new Request('https://f', { method: 'POST', headers: { Authorization: `Bearer ${who}` }, body: JSON.stringify(body) })); return [r.status, await r.json()]; };
  return { ask, made };
}

test('Link zum Zurücksetzen: nur für den Admin', async () => {
  const { ask, made } = setup();
  assert.equal((await ask('fremd', { email: 'oma@t.de' }))[0], 401);
  assert.equal((await ask('kind', { email: 'oma@t.de' }))[0], 403);
  assert.deepEqual(made, []); // es wurde gar nicht erst einer erstellt
  assert.deepEqual(await ask('chef', { email: ' Oma@T.de ' }), [200, { token: 'abc123' }]);
  assert.deepEqual(made, [['recovery', 'oma@t.de']]);
});

test('Link zum Zurücksetzen: unbekannte und ungültige Adresse', async () => {
  const { ask } = setup();
  assert.deepEqual(await ask('chef', { email: 'niemand@t.de' }), [200, { token: null }]);
  assert.equal((await ask('chef', { email: 'keine Adresse' }))[0], 400);
  assert.equal((await ask('chef', {}))[0], 400);
});
