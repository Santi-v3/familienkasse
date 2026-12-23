import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encrypt, vapidHeader, createKeys, createHandler, isPushService, reminderText, b64url, unb64url } from '../supabase/functions/notify/index.ts';

const importPair = async (pub, priv) => {
  const raw = unb64url(pub);
  const jwk = { kty: 'EC', crv: 'P-256', x: b64url(raw.slice(1, 33)), y: b64url(raw.slice(33)), d: priv };
  const alg = { name: 'ECDH', namedCurve: 'P-256' };
  return { publicKey: await crypto.subtle.importKey('raw', raw, alg, true, []), privateKey: await crypto.subtle.importKey('jwk', jwk, alg, true, ['deriveBits']) };
};

test('Verschlüsselung stimmt mit dem Beispiel aus RFC 8291 überein', async () => {
  const pair = await importPair('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw');
  const body = await encrypt('When I grow up, I want to be a watermelon',
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg',
    { pair, salt: unb64url('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.equal(b64url(body), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('Absender-Nachweis ist gültig signiert', async () => {
  const keys = await createKeys();
  const header = await vapidHeader('https://web.push.apple.com/abc', keys, 'https://example.org');
  const [, head, claims, sig] = header.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=/);
  assert.equal(JSON.parse(atob(claims)).aud, 'https://web.push.apple.com');
  const pub = await crypto.subtle.importKey('raw', unb64url(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, unb64url(sig), new TextEncoder().encode(`${head}.${claims}`)));
});

test('nur echte Push-Dienste', () => {
  assert.ok(isPushService('https://web.push.apple.com/x'));
  assert.ok(isPushService('https://fcm.googleapis.com/x'));
  for (const bad of ['http://web.push.apple.com/x', 'https://evil.com/push.apple.com', 'https://xpush.apple.com.evil.com', 'https://localhost/', 'quatsch']) assert.ok(!isPushService(bad), bad);
});

test('Funktion: nur an Familienmitglieder, die es wollen, nie an sich selbst', async () => {
  const H = '11111111-1111-1111-1111-111111111111';
  const device = b64url(await crypto.subtle.exportKey('raw', (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])).publicKey));
  const dev = (user, name, prefs = {}) => ({ user_id: user, endpoint: `https://web.push.apple.com/${name}`, p256dh: device, auth: 'BTBZMqHH6r4Tts7J_aSIgg', prefs });
  let secret; const pushed = []; const removed = [];
  const fake = async (url, init = {}) => {
    const json = (o, status = 200) => new Response(o === null ? '' : JSON.stringify(o), { status });
    if (url.includes('/auth/v1/user')) { const t = init.headers.Authorization; return t === 'Bearer ich' ? json({ id: 'ich' }) : t === 'Bearer fremd' ? json({ id: 'fremd' }) : json({}, 401); }
    if (url.includes('app_secrets')) { if (init.method === 'POST') { secret ??= JSON.parse(init.body).value; return json(null, 201); } return json(secret ? [{ value: secret }] : []); }
    if (url.includes('memberships')) return json([{ user_id: 'ich' }, { user_id: 'mama' }, { user_id: 'papa' }]);
    if (url.includes('push_subscriptions')) { if (init.method === 'DELETE') { removed.push(url); return json(null); } return json([dev('ich', 'ich'), dev('mama', 'mama'), dev('mama', 'altes-handy'), dev('papa', 'papa', { entries: false }), dev('weg', 'weg')]); }
    if (url.endsWith('altes-handy')) return json({}, 410);
    pushed.push(url); return json(null, 201);
  };
  const handler = createHandler({ url: 'https://p.supabase.co', secret: 'sb_secret_x', fetch: fake });
  const ask = async (token, body) => { const r = await handler(new Request('https://f', { method: 'POST', headers: { Authorization: token }, body: JSON.stringify(body) })); return [r.status, await r.json()]; };
  const messages = ['ich', 'mama', 'papa', 'weg'].map((user_id) => ({ user_id, title: 'Rewe', body: '10 €' }));

  assert.equal((await ask('', { action: 'key' }))[0], 401);
  assert.equal(unb64url((await ask('Bearer ich', { action: 'key' }))[1].publicKey).length, 65);
  assert.equal((await ask('Bearer fremd', { household_id: H, kind: 'entries', messages }))[0], 403);
  assert.deepEqual(await ask('Bearer ich', { household_id: H, kind: 'entries', messages }), [200, { sent: 1 }]);
  assert.deepEqual(pushed, ['https://web.push.apple.com/mama']);
  assert.equal(removed.length, 1); // abgemeldetes Gerät aufgeräumt
});

test('Abrechnungstag: Text für die, die zahlen, und die, die bekommen', () => {
  const x = { group_name: 'Familie', until: '2026-10-31', open_cents: -123405 };
  assert.deepEqual(reminderText(x), { title: 'Familie: Oktober begleichen', body: 'Heute ist Abrechnungstag. Du hast noch etwas zu zahlen.' });
  assert.match(reminderText({ ...x, open_cents: 500 }).body, /Du bekommst noch Geld/);
});

test('Abrechnungstag: nur mit dem Schlüssel der Datenbank, nur wer offen ist und erinnert werden will', async () => {
  const device = b64url(await crypto.subtle.exportKey('raw', (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])).publicKey));
  const dev = (user, prefs = {}) => ({ user_id: user, endpoint: `https://web.push.apple.com/${user}`, p256dh: device, auth: 'BTBZMqHH6r4Tts7J_aSIgg', prefs });
  const vapid = await createKeys(); const pushed = [];
  const fake = async (url) => {
    const json = (o) => new Response(JSON.stringify(o));
    if (url.includes('name=eq.reminders')) return json([{ value: { key: 'geheim' } }]);
    if (url.includes('name=eq.vapid')) return json([{ value: vapid }]);
    if (url.includes('due_settlements')) return json(['mama', 'papa'].map((user_id) => ({ user_id, group_name: 'Familie', until: '2026-10-31', open_cents: -500 })));
    if (url.includes('push_subscriptions')) { assert.match(url, /in\.\(mama,papa\)/); return json([dev('mama'), dev('papa', { reminders: false })]); }
    if (url.includes('/auth/v1/')) return new Response('{}', { status: 401 });
    pushed.push(url); return new Response('', { status: 201 });
  };
  const handler = createHandler({ url: 'https://p.supabase.co', secret: 'sb_secret_x', fetch: fake });
  const ask = async (headers) => { const r = await handler(new Request('https://f', { method: 'POST', headers, body: '{}' })); return [r.status, await r.json()]; };
  assert.equal((await ask({ 'x-reminder-key': 'falsch' }))[0], 401);
  assert.equal((await ask({}))[0], 401);
  assert.deepEqual(await ask({ 'x-reminder-key': 'geheim' }), [200, { sent: 1 }]);
  assert.deepEqual(pushed, ['https://web.push.apple.com/mama']);
});

test('Probe: geht nur an die eigenen Geräte, abgemeldete werden aufgeräumt', async () => {
  const device = b64url(await crypto.subtle.exportKey('raw', (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])).publicKey));
  const dev = (name) => ({ user_id: 'ich', endpoint: `https://web.push.apple.com/${name}`, p256dh: device, auth: 'BTBZMqHH6r4Tts7J_aSIgg', prefs: { entries: false } });
  const vapid = await createKeys(); const pushed = []; const deleted = []; let signedIn = true;
  const fake = async (url, init = {}) => {
    const json = (o) => new Response(JSON.stringify(o));
    if (url.includes('/auth/v1/')) return signedIn ? json({ id: 'ich' }) : new Response('{}', { status: 401 });
    if (url.includes('name=eq.vapid')) return json([{ value: vapid }]);
    if (init.method === 'DELETE') { deleted.push(decodeURIComponent(url).split('/').pop()); return new Response(''); }
    if (url.includes('push_subscriptions')) { assert.match(url, /user_id=eq\.ich&/); return json([dev('neu'), dev('alt')]); }
    pushed.push(url); return new Response('', { status: url.endsWith('alt') ? 410 : 201 });
  };
  const handler = createHandler({ url: 'https://p.supabase.co', secret: 'sb_secret_x', fetch: fake });
  const ask = async () => { const r = await handler(new Request('https://f', { method: 'POST', body: JSON.stringify({ action: 'test', user_id: 'fremd', messages: [{ user_id: 'fremd', title: 'x' }] }) })); return [r.status, await r.json()]; };
  assert.deepEqual(await ask(), [200, { sent: 1 }]);
  assert.equal(pushed.length, 2); assert.deepEqual(deleted, ['alt']);
  signedIn = false;
  assert.equal((await ask())[0], 401);
});
