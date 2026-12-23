import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commonTitles, guessCategory } from '../js/guess.js';

const e = (title, cat, date) => ({ title, cat, date });

test('Kategorie: wie beim letzten Mal, sonst nach Stichwort', () => {
  const list = [e('Pizza', 'restaurant', '2026-11-01'), e('pizza ', 'lebensmittel', '2026-12-01')];
  assert.equal(guessCategory('Pizza', list), 'lebensmittel');
  assert.equal(guessCategory('Spülmittel und Müllbeutel', list), 'haushalt');
  assert.equal(guessCategory('Staubsaugerbeutel', []), 'haushalt');
  assert.equal(guessCategory('Apotheke', []), 'gesundheit');
  assert.equal(guessCategory('Wocheneinkauf', list), null);
  for (const food of ['Gasthaus-Senf', 'Strombolikuchen', 'Kaffee', 'Einkauf', '']) assert.equal(guessCategory(food, []), null);
});

test('Vorschläge: häufigste Titel zuerst, ohne Doppelte', () => {
  const list = [e('Bäcker', 'x', '2026-12-01'), e('Wocheneinkauf', 'x', '2026-12-02'), e('wocheneinkauf', 'x', '2026-12-09'), e('', 'x', '2026-12-10')];
  assert.deepEqual(commonTitles(list), ['wocheneinkauf', 'Bäcker']);
  assert.equal(commonTitles(list, 1).length, 1);
});
