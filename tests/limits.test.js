import test from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, backup, fill, keepAlive, lasts, runState, size, todo } from '../js/limits.js';

const ok = { dbBytes: 28e6, fileBytes: 35e3, fileBytes30: 35e3, active30: 1, crashes7: 0, backupAt: new Date().toISOString() };
const fine = { text: 'in Ordnung', level: 'good' };
const github = { bytes: 8e6, pages: fine, tests: fine, awake: fine };

test('Größen lesbar', () => {
  assert.equal(size(34955), '35 KB');
  assert.equal(size(5.5 * 1024 ** 2), '5,5 MB');
  assert.equal(size(LIMITS.db), '500 MB');
  assert.equal(size(LIMITS.files), '1 GB');
});
test('Füllstand: Stufen und nie über 100', () => {
  assert.deepEqual(fill(0, 100), { percent: 0, text: '0 %', level: 'ok' });
  assert.equal(fill(0.4, 100).text, 'unter 1 %');
  assert.equal(fill(69.9, 100).level, 'ok');
  assert.equal(fill(70, 100).level, 'soon');
  assert.equal(fill(90, 100).level, 'now');
  assert.equal(fill(89.9, 100).text, '89 %');
  assert.equal(fill(130, 100).percent, 100);
});
test('Reichweite', () => {
  assert.equal(lasts(10, 100, 0), '');
  assert.equal(lasts(100, 100, 5), 'voll');
  assert.equal(lasts(95, 100, 10), 'reicht keinen Monat mehr');
  assert.equal(lasts(90, 100, 10), 'reicht etwa 1 Monat');
  assert.equal(lasts(0, 100, 4), 'reicht etwa 2 Jahre');
  assert.equal(lasts(0, 1000, 1), 'reicht über 10 Jahre');
});
test('GitHub-Abläufe', () => {
  assert.equal(runState(undefined).text, 'noch nie gelaufen');
  assert.equal(runState({ status: 'in_progress' }).text, 'läuft gerade');
  assert.equal(runState({ status: 'completed', conclusion: 'failure' }).level, 'now');
  const now = Date.parse('2026-12-23T12:00:00Z');
  const run = (at) => ({ status: 'completed', conclusion: 'success', updated_at: at });
  assert.equal(keepAlive({ state: 'active' }, run('2026-12-21T06:17:00Z'), now).level, 'good');
  assert.equal(keepAlive({ state: 'active' }, run('2026-12-10T06:17:00Z'), now).text, 'überfällig');
  assert.equal(keepAlive({ state: 'disabled_inactivity' }, run('2026-12-21T06:17:00Z'), now).level, 'now');
  assert.equal(keepAlive({ state: 'active' }, undefined, now).level, '');
});
test('Wöchentliche Sicherung', () => {
  const now = Date.parse('2026-12-31T12:00:00Z');
  assert.equal(backup('2026-12-27T02:23:00Z', now).level, 'good');
  assert.equal(backup('2026-12-20T02:23:00Z', now).text, 'überfällig');
  assert.equal(backup(null, now).text, 'noch keine');
  assert.match(todo({ stats: { ...ok, backupAt: null } })[0].text, /Sicherung/);
  assert.match(todo({ stats: { ...ok, overdue: 1 } })[0].text, /aufgeräumt/);
});
test('Zu tun: nichts, wenn alles passt; Dringendes zuerst', () => {
  assert.deepEqual(todo({ stats: ok, github }), []);
  assert.deepEqual(todo({}), []);
  const list = todo({ stats: { ...ok, crashes7: 1, fileBytes: 0.95 * LIMITS.files }, github: { ...github, awake: { text: 'abgeschaltet', level: 'now' } } });
  assert.deepEqual(list.map((x) => x.level), ['now', 'soon', 'soon']);
  assert.match(list[0].text, /^Foto-Speicher zu 95 % voll/);
  assert.match(list[1].text, /^1 Absturz /);
});
