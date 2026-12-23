/**
 * Supabase Edge Function „reset-link“: Hat jemand das Passwort vergessen, erstellt der Admin
 * der App hiermit einen Link zum Zurücksetzen und schickt ihn selbst weiter (z. B. per WhatsApp).
 * Nötig, weil der Gratis-Mailversand von Supabase nur Teammitglieder erreicht.
 *
 * Einrichten: Supabase → Edge Functions → „Deploy a new function“ → „Via Editor“,
 * Name `reset-link`, diesen ganzen Text einfügen, Deploy.
 *
 * Antwort ist ein Einmal-Schlüssel, der nach einer Stunde verfällt. Aufrufen darf das nur,
 * wessen Konto in der Tabelle `admins` steht.
 */
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

export function createHandler({ url, secret, fetch: call = fetch }) {
  const admin = { apikey: secret, 'Content-Type': 'application/json', ...(secret.startsWith('sb_') ? {} : { Authorization: `Bearer ${secret}` }) };
  return async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    try {
      const who = await call(`${url}/auth/v1/user`, { headers: { apikey: secret, Authorization: req.headers.get('Authorization') || '' } });
      const id = who.ok ? (await who.json()).id : null;
      if (!id) return reply({ error: 'nicht angemeldet' }, 401);
      const allowed = await call(`${url}/rest/v1/admins?user_id=eq.${encodeURIComponent(id)}&select=user_id`, { headers: admin });
      if (!allowed.ok) throw new Error(`Datenbank: ${allowed.status}`);
      if (!(await allowed.json()).length) return reply({ error: 'nur für den Admin' }, 403);

      const { email } = await req.json();
      if (typeof email !== 'string' || !/^\S+@\S+$/.test(email.trim())) return reply({ error: 'ungültige Adresse' }, 400);
      const made = await call(`${url}/auth/v1/admin/generate_link`, { method: 'POST', headers: admin, body: JSON.stringify({ type: 'recovery', email: email.trim().toLowerCase() }) });
      if (made.status === 404) return reply({ token: null }); // kein Konto mit dieser Adresse
      if (!made.ok) throw new Error(`Anmeldung: ${made.status} ${await made.text()}`);
      return reply({ token: (await made.json()).hashed_token });
    } catch (e) {
      console.error(e);
      return reply({ error: 'Link konnte nicht erstellt werden' }, 500);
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
