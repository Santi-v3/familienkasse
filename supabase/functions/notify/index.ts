/**
 * Supabase Edge Function „notify“: schickt Mitteilungen an die Geräte der Gruppe.
 *
 * Einrichten: Supabase → Edge Functions → „Deploy a new function“ → „Via Editor“,
 * Name `notify`, diesen ganzen Text einfügen, Deploy. Mehr ist nicht nötig:
 * Das Schlüsselpaar für Web Push erzeugt die Funktion beim ersten Aufruf selbst
 * und legt es in der Tabelle `app_secrets` ab, die nur sie lesen kann.
 *
 * Ohne fremde Bibliotheken: Verschlüsselung nach RFC 8291 und Absender-Nachweis
 * (VAPID) nach RFC 8292 mit der eingebauten Web-Crypto-Schnittstelle.
 */

const enc = new TextEncoder();
export const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const EC = (name) => ({ name, namedCurve: 'P-256' });

async function hkdf(salt, secret, info, length) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** Verschlüsselt den Text für genau ein Gerät (aes128gcm). `fixed` nur für Tests. */
export async function encrypt(text, p256dh, auth, fixed = null) {
  const device = unb64url(p256dh);
  const pair = fixed?.pair ?? await crypto.subtle.generateKey(EC('ECDH'), true, ['deriveBits']);
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const own = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const deviceKey = await crypto.subtle.importKey('raw', device, EC('ECDH'), false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: deviceKey }, pair.privateKey, 256));
  const ikm = await hkdf(unb64url(auth), shared, concat(enc.encode('WebPush: info\0'), device, own), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(enc.encode(text), new Uint8Array([2]))));
  return concat(salt, new Uint8Array([0, 0, 16, 0, own.length]), own, cipher);
}

/** Absender-Nachweis für den Push-Dienst (bei iPhones: Apple). */
export async function vapidHeader(endpoint, keys, contact, now = Date.now()) {
  const part = (o) => b64url(enc.encode(JSON.stringify(o)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact })}`;
  const key = await crypto.subtle.importKey('jwk', keys.privateKey, EC('ECDSA'), false, ['sign']);
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned));
  return `vapid t=${unsigned}.${b64url(signature)}, k=${keys.publicKey}`;
}
export async function createKeys() {
  const pair = await crypto.subtle.generateKey(EC('ECDSA'), true, ['sign', 'verify']);
  const { kty, crv, x, y, d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKey: b64url(await crypto.subtle.exportKey('raw', pair.publicKey)), privateKey: { kty, crv, x, y, d } };
}

/** Nur echte Push-Dienste anrufen, keine beliebigen Adressen. */
export const isPushService = (endpoint) => {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && /(^|\.)(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname);
  } catch { return false; }
};

/** Nachricht am Abrechnungstag; `open_cents` unter null heißt: Diese Person zahlt noch. */
export function reminderText({ group_name: group, until, open_cents: cents }) {
  const month = new Date(`${until}T12:00:00Z`).toLocaleDateString('de-DE', { month: 'long', timeZone: 'UTC' });
  return { title: `${group}: ${month} begleichen`, body: `Heute ist Abrechnungstag. ${cents < 0 ? 'Du hast noch etwas zu zahlen.' : 'Du bekommst noch Geld.'}` };
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const KINDS = ['entries', 'changes', 'reminders'];

export function createHandler({ url, secret, fetch: call = fetch }) {
  const admin = { apikey: secret, 'Content-Type': 'application/json', ...(secret.startsWith('sb_') ? {} : { Authorization: `Bearer ${secret}` }) };
  async function db(path, init = {}) {
    const res = await call(`${url}/rest/v1/${path}`, { ...init, headers: { ...admin, ...init.headers } });
    if (!res.ok) throw new Error(`Datenbank: ${res.status} ${await res.text()}`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }
  async function vapidKeys() {
    const read = async () => (await db('app_secrets?name=eq.vapid&select=value'))[0]?.value;
    const found = await read();
    if (found) return found;
    // Rufen zwei Geräte gleichzeitig an, gewinnt das erste Schlüsselpaar
    await db('app_secrets', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates' }, body: JSON.stringify({ name: 'vapid', value: await createKeys() }) });
    return read();
  }

  /** Schickt jedem Gerät die Nachricht seiner Person. `messageFor` liefert nichts, wenn es keine gibt. */
  async function deliver(devices, kind, messageFor, keys, contact) {
    let sent = 0;
    await Promise.all(devices.map(async (d) => {
      const m = messageFor(d.user_id);
      if (!m || d.prefs?.[kind] === false || !isPushService(d.endpoint)) return;
      const payload = JSON.stringify({ title: String(m.title).slice(0, 100), body: String(m.body || '').slice(0, 300) });
      const res = await call(d.endpoint, {
        method: 'POST',
        headers: { Authorization: await vapidHeader(d.endpoint, keys, contact || 'https://supabase.com'), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'normal' },
        body: await encrypt(payload, d.p256dh, d.auth),
      });
      if (res.ok) sent += 1;
      else if (res.status === 404 || res.status === 410) await db(`push_subscriptions?endpoint=eq.${encodeURIComponent(d.endpoint)}`, { method: 'DELETE' }); // Gerät abgemeldet
      else console.error('Push-Dienst antwortet', res.status, await res.text());
    }));
    return sent;
  }
  /** Abrechnungstag: Die Datenbank ruft abends an und weiß, bei wem noch etwas offen ist (supabase.sql). */
  async function remindAll(key) {
    const [saved] = await db('app_secrets?name=eq.reminders&select=value');
    if (!saved?.value.key || key !== saved.value.key) return reply({ error: 'keine Berechtigung' }, 401);
    const due = await db('rpc/due_settlements', { method: 'POST', body: '{}' });
    if (!due.length) return reply({ sent: 0 });
    const devices = await db(`push_subscriptions?user_id=in.(${[...new Set(due.map((x) => x.user_id))].join(',')})&select=*`);
    const keys = await vapidKeys();
    let sent = 0;
    for (const x of due) { // eine Person kann in mehreren Gruppen sein
      const message = reminderText(x);
      sent += await deliver(devices, 'reminders', (id) => (id === x.user_id ? message : null), keys);
    }
    return reply({ sent });
  }

  return async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    try {
      const reminderKey = req.headers.get('x-reminder-key');
      if (reminderKey) return await remindAll(reminderKey);
      // Wer ruft an? Nur angemeldete Personen.
      const who = await call(`${url}/auth/v1/user`, { headers: { apikey: secret, Authorization: req.headers.get('Authorization') || '' } });
      if (!who.ok) return reply({ error: 'nicht angemeldet' }, 401);
      const { id: sender } = await who.json();
      const input = await req.json();
      const keys = await vapidKeys();
      if (input.action === 'key') return reply({ publicKey: keys.publicKey });
      if (input.action === 'test') { // Probe nur an die eigenen Geräte; der Text steht fest
        const own = await db(`push_subscriptions?user_id=eq.${sender}&select=*`);
        return reply({ sent: await deliver(own, 'test', () => ({ title: 'Miau! Es klappt.', body: 'So kommen Mitteilungen der Familienkasse bei dir an.' }), keys, input.contact) });
      }

      const { household_id: household, kind } = input;
      const messages = Array.isArray(input.messages) ? input.messages.slice(0, 50) : [];
      if (!/^[0-9a-f-]{36}$/i.test(household || '') || !KINDS.includes(kind)) return reply({ error: 'ungültige Anfrage' }, 400);
      const members = (await db(`memberships?household_id=eq.${household}&select=user_id`)).map((m) => m.user_id);
      if (!members.includes(sender)) return reply({ error: 'keine Berechtigung' }, 403);

      const devices = await db(`push_subscriptions?user_id=in.(${members.join(',')})&select=*`);
      const messageFor = (id) => (id !== sender && members.includes(id) ? messages.find((x) => x.user_id === id) : null);
      const sent = await deliver(devices, kind, messageFor, keys, input.contact);
      return reply({ sent });
    } catch (e) {
      console.error(e);
      return reply({ error: 'Mitteilung konnte nicht gesendet werden' }, 500);
    }
  };
}

// Start auf Supabase (in den Tests gibt es kein Deno)
if (globalThis.Deno) {
  const { env } = globalThis.Deno;
  const secrets = JSON.parse(env.get('SUPABASE_SECRET_KEYS') || '{}');
  const secret = secrets.default || Object.values(secrets)[0] || env.get('SUPABASE_SERVICE_ROLE_KEY');
  globalThis.Deno.serve(createHandler({ url: env.get('SUPABASE_URL'), secret }));
}
