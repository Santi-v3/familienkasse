/**
 * Supabase Edge Function „cleanup“: löscht Gruppen endgültig, samt Fotos, wenn die 7 Tage zum
 * Zurückholen vorbei sind. Die Datenbank ruft sie jede Nacht auf, wenn etwas fällig ist (supabase.sql).
 *
 * Einrichten: Supabase → Edge Functions → „Deploy a new function“ → „Via Editor“, Name `cleanup`,
 * diesen ganzen Text einfügen, Deploy. Danach in den Einstellungen der Funktion „Verify JWT“ ausschalten:
 * Sie prüft selbst, ob der Aufruf von der Datenbank kommt. Den Schlüssel dafür legt schedule_cleanup() an.
 */
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export function createHandler({ url, secret, fetch: call = fetch }) {
  const headers = { apikey: secret, 'Content-Type': 'application/json', ...(secret.startsWith('sb_') ? {} : { Authorization: `Bearer ${secret}` }) };
  async function api(path, method = 'GET', body = undefined) {
    const res = await call(`${url}${path}`, { method, headers, body: body && JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} ${path.split('?')[0]}: ${res.status} ${await res.text()}`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }
  async function clearPhotos(group) {
    // Profilfotos von früher liegen noch im Ordner der Gruppe. Wer so eines benutzt, behält es.
    const keep = new Set((await api(`/rest/v1/profiles?photo=like.${group}/*&select=photo`)).map((p) => p.photo));
    let offset = 0;
    for (;;) {
      const found = (await api('/storage/v1/object/list/photos', 'POST', { prefix: group, limit: 500, offset, sortBy: { column: 'name', order: 'asc' } })).map((f) => `${group}/${f.name}`);
      const prefixes = found.filter((path) => !keep.has(path));
      if (prefixes.length) await api('/storage/v1/object/photos', 'DELETE', { prefixes });
      if (found.length < 500) return;
      offset += found.length - prefixes.length;
    }
  }

  return async (req) => {
    try {
      const [saved] = await api('/rest/v1/app_secrets?name=eq.cleanup&select=value');
      if (!saved?.value.key || req.headers.get('x-cleanup-key') !== saved.value.key) return reply({ error: 'keine Berechtigung' }, 401);
      const due = `delete_after=lt.${new Date().toISOString()}`;
      const groups = await api(`/rest/v1/households?${due}&select=id&limit=20`);
      for (const { id } of groups) { // erst die Fotos: Klappt das nicht, ist die Gruppe in der nächsten Nacht noch einmal dran
        await clearPhotos(id);
        await api(`/rest/v1/households?id=eq.${id}&${due}`, 'DELETE');
      }
      return reply({ deleted: groups.length });
    } catch (e) {
      console.error(e);
      return reply({ error: 'Aufräumen hat nicht geklappt' }, 500);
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
