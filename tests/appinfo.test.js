import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { appInfo } from '../js/appinfo.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const all = (o) => JSON.stringify(appInfo(o));
const rowOf = (o, title) => appInfo(o).flatMap((s) => s.rows).find((r) => r.title === title)?.text;

test('Gruppe: nennt, wer ein Konto hat', () => {
  assert.match(rowOf({ group: 'Familie', names: ['Mama', 'Papa', 'Lena'] }, 'Gruppe „Familie“'), /^Mama, Papa und Lena sehen alle Einträge.* können Einträge ändern\.$/);
  assert.match(rowOf({ group: 'Familie', names: ['Lena'] }, 'Gruppe „Familie“'), /^Lena sieht alle Einträge.* kann Einträge ändern\.$/);
  assert.doesNotMatch(all({}), /Gruppe „/);
});

test('Behauptet nichts, was noch nicht geladen ist', () => {
  assert.equal(rowOf({}, 'Admin-Dashboard'), 'Zeigt nur Zahlen, keine Einträge.');
  assert.match(rowOf({ admins: 1 }, 'Admin-Dashboard'), /nur dein Konto/);
  assert.match(rowOf({ admins: 2 }, 'Admin-Dashboard'), /2 Konten/);
  assert.match(all({ signupOpen: true }), /Registrierung ist offen/);
  assert.doesNotMatch(all({ signupOpen: false }) + all({}), /Registrierung/);
});

test('Jeder fremde Dienst im Programm steht in der App-Info', () => {
  const files = ['index.html', 'config.js', 'sw.js', ...readdirSync(new URL('../js', import.meta.url)).map((f) => `js/${f}`),
    ...readdirSync(new URL('../supabase/functions', import.meta.url)).map((f) => `supabase/functions/${f}/index.ts`)];
  const names = { 'supabase.co': 'Supabase', 'supabase.com': 'Supabase', 'github.com': 'GitHub', 'jsdelivr.net': 'jsDelivr', 'cloudflare.com': 'Cloudflare' };
  const ignored = new Set(['w3.org', 'beispiel.de']); // Namensraum von SVG, Platzhalter
  const text = all({});
  for (const file of files) {
    for (const [, host] of read(file).matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
      const domain = host.toLowerCase().split('.').slice(-2).join('.');
      if (ignored.has(domain) || host.startsWith('DEIN-')) continue;
      assert.ok(names[domain] && text.includes(names[domain]), `${host} (${file}) fehlt in js/appinfo.js`);
    }
  }
});

test('Fristen stimmen mit der Datenbank überein', () => {
  const sql = read('supabase.sql');
  assert.match(sql, /delete from public\.doc_backups where ended_at < now\(\) - interval '90 days'/);
  assert.match(rowOf({}, 'Sicherung'), /90 Tage/);
  assert.match(sql, /delete_after = now\(\) \+ interval '7 days'/);
  assert.match(rowOf({}, 'Gruppe'), /7 Tage/);
  assert.match(sql, /'photos', 'photos', false/); // Foto-Speicher ist nicht öffentlich
});
