/* Entscheidet index.html richtig, ob Einstein beim Öffnen begrüßt? Das Skript läuft vor allen Modulen, darum hier mit nachgebautem Browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('fk-weiter'));
const storage = (data) => ({ getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); } });

/** Öffnet die Seite einmal. `leave` spielt nach, wie sie wieder verlassen wird. */
function open({ session = {}, prefs = {}, hash = '' } = {}) {
  const on = {};
  const hello = { hidden: true, style: { setProperty() {} } };
  const document = { visibilityState: 'visible', getElementById: () => hello, querySelectorAll: () => [] };
  vm.runInNewContext(script, {
    document, sessionStorage: storage(session), localStorage: storage({ 'fk-prefs': JSON.stringify(prefs) }), location: { hash }, navigator: {}, window: {}, innerHeight: 800,
    addEventListener: (type, fn) => { on[type] = fn; }, setTimeout() {}, matchMedia: () => ({ matches: false }),
  });
  return { greets: !hello.hidden, leave: (visible) => { document.visibilityState = visible ? 'visible' : 'hidden'; on.pagehide(); } };
}

test('Begrüßung bei jedem Öffnen, auch wenn das iPhone den alten Speicher wiederherstellt', () => {
  const session = {};
  const first = open({ session });
  assert.equal(first.greets, true);
  first.leave(false); // App geschlossen: erst im Hintergrund, dann beendet
  assert.equal(open({ session }).greets, true);
  assert.equal(open({ session: { 'fk-hallo': '1', 'fk-weiter': String(Date.now() - 60000) } }).greets, true);
});
test('Keine Begrüßung beim Neuladen, vor einer angefangenen Eingabe, bei besonderen Links und ohne Einstein', () => {
  const session = {};
  open({ session }).leave(true); // neu geladen, während man die Seite sieht
  assert.equal(open({ session }).greets, false);
  assert.equal(open({ session: { 'fk-draft': '{}' } }).greets, false);
  assert.equal(open({ hash: '#passwort=x' }).greets, false);
  assert.equal(open({ prefs: { einstein: false } }).greets, false);
});
