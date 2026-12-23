import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCents, centsToInput } from '../js/util.js';

test('Beträge lesen: Komma, Punkt und Tausenderpunkt', () => {
  const cases = { '12,50': 1250, '12.5': 1250, '0,99': 99, '1.200': 120000, '1.200,50': 120050, '1.234.567': 123456700, '1200': 120000, ' 7 € ': 700, '-0,50': -50, '-1.200': -120000 };
  for (const [text, cents] of Object.entries(cases)) assert.equal(parseCents(text), cents, text);
  for (const text of ['', 'abc', '1,2,3']) assert.ok(Number.isNaN(parseCents(text)), text);
  for (const cents of [1, 99, 120000, -50]) assert.equal(parseCents(centsToInput(cents)), cents);
});
