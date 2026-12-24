import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commonTitles } from '../js/guess.js';

const e = (title, date) => ({ title, date });

test('Vorschläge: häufigste Titel zuerst, ohne Doppelte', () => {
  const list = [e('Bäcker', '2026-12-01'), e('Wocheneinkauf', '2026-12-02'), e('wocheneinkauf', '2026-12-09'), e('', '2026-12-10')];
  assert.deepEqual(commonTitles(list), ['wocheneinkauf', 'Bäcker']);
  assert.equal(commonTitles(list, 1).length, 1);
});
