/* Texte, wie die Texterkennung sie aus schlechten Fotos liest. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestReading, parseReceipt } from '../js/receipt.js';

const today = new Date('2026-12-23T18:00');
const read = (text) => parseReceipt(text, today);
const names = (r) => r.positionen.map((p) => p.name);
const TAX = 'MwSt Netto Steuer Brutto\nB 7% 11,25 0,75 12,00';

test('„Netto“ in der Steuertabelle ist nicht der Laden', () => {
  assert.equal(read(`Bäckerei Merzenich\nSülzburgstr. 40\n8x Brötchen 4,40 B\nSumme EUR 4,40\nBar EUR 4,40\n${TAX}\n04.10.26 09:08`).haendler, 'Bäckerei');
  assert.equal(read(`PENNY Markt\nBarbarossaplatz 4\nSalami 2,49 B\nSUMME EUR 2,49\n${TAX}`).haendler, 'PENNY');
  assert.deepEqual([read(`Gasthaus Zum Hirsch\nTisch 12\n4x Gänsebraten 99,60 A\nGesamt EUR 99,60\n${TAX}`)].map((r) => [r.haendler, r.kategorie]), [['Gasthaus Zum Hirsch', 'restaurant']]);
  assert.equal(read(`Netto Marken-Discount\nBerrenrather Str. 200\nReis 1kg 1,89 B\nSUMME EUR 1,89\n${TAX}`).haendler, 'Netto');
});

test('Preise mit Leerzeichen und verlesenen Zeichen', () => {
  const r = read('EDEKA\nKöln\nBauernbrot 750g 3, 49 B\nJoghurt 3/54 B\nBananen 1,878\nHonig 7:90\nSUMME EUR 16, 80\nGeg. girocard EUR 16, 80\n30.11.2026 17:50');
  assert.deepEqual([r.summe, r.stand, r.datum], [16.8, 'sicher', '2026-11-30']);
  assert.deepEqual(r.positionen.map((p) => p.preis), [3.49, 3.54, 1.87, 7.9]);
});

test('Menge und Einzelpreis sind kein eigener Artikel', () => {
  const r = read('REWE\nMarkt GmbH\nEnergy Drink 11,94 A\n6 Stk x 1,99\nRispentomaten 2,45 B\n0,820 kg x 2,99 EUR/kg\nMais 1,98 B\n2 Stk x 0,99\nSUMME EUR 16,37\nGeg. girocard EUR 16,37');
  assert.deepEqual(names(r), ['Energy Drink', 'Rispentomaten', 'Mais']);
});

test('Prozent im Namen, Rabatt und Pfand zählen mit', () => {
  const r = read('REWE\nMarkt GmbH\nMilch 1,5% 1,09 B\nPFAND 0,25 EUR 1,00 A *\nRabatt App 10% -0,50 B\nSUMME EUR 1,59');
  assert.deepEqual([r.positionen.length, r.summe, r.stand], [3, 1.59, 'sicher']);
});

test('Abgerissener Bon: Die Summe fehlt und wird nicht als gelesen ausgegeben', () => {
  const r = read('LIDL\nVenloer Str. 310\nHähnchenbrust 7,99 B\nPaprika Mix 2,29 B');
  assert.deepEqual([r.stand, r.summe, r.datum], ['geschaetzt', 10.28, null]);
});

test('Verdeckte Summe: Zahlen aus der Steuertabelle sind nicht die Summe', () => {
  const r = read('EDEKA\nKöln\nButter 2,29 B\nEier 3,19 B\nSUMME EUR 6\nGeg. girocard EUR ©\nMwSt Netto Steuer Brutto\nB 7% 21,11 1,41 22,52');
  assert.deepEqual([r.stand, r.summe], ['geschaetzt', 5.48]);
});

test('Summe und Zahlung widersprechen sich: unsicher', () => {
  assert.equal(read('REWE\nMarkt\nBrot 3,49 B\nSUMME EUR 84,30\nGeg. girocard EUR 84,37').stand, 'unsicher');
});

test('Bar bezahlt: gegeben minus Rückgeld bestätigt die Summe', () => {
  const r = read('HOFLADEN SCHMITZ\nFeldweg 2\nKürbis 4.20\nSUMME 22.40\nBAR 30.00\nZURÜCK 7.60');
  assert.deepEqual([r.haendler, r.summe, r.stand, r.hinweis], ['HOFLADEN SCHMITZ', 22.4, 'sicher', 'Bar bezahlt']);
});

test('Kopf abgerissen: kein Artikel als Laden. Falsch gelesenes Jahr: kein Datum', () => {
  const r = read('Gurke\nMüsli 3,49 B\nHonig 4,99 B\nSUMME EUR 22,10\nGeg. girocard EUR 22,10\n16.11.2028 12:02');
  assert.deepEqual([r.haendler, r.datum], ['', null]);
  assert.equal(read('REWE\nSumme 5,00\n01:.12:2026').datum, '2026-12-01');
});

test('Mehrere Versuche: der beste zählt, Lücken werden gefüllt', () => {
  const a = { haendler: '', datum: '2026-12-01', summe: 9, stand: 'unsicher', positionen: [], hinweis: '', kategorie: 'sonstiges' };
  const b = { ...a, haendler: 'REWE', datum: null, positionen: [{ name: 'Brot', preis: 9 }] };
  const none = { fehler: 'kein Betrag' };
  assert.deepEqual(bestReading([none, none]), none);
  assert.deepEqual(bestReading([a, none, b]), { ...b, datum: '2026-12-01', stand: 'sicher' });
  assert.equal(bestReading([a, { ...b, summe: 8 }]).stand, 'unsicher');
  assert.equal(bestReading([{ ...a, stand: 'geschaetzt', summe: 99 }, { ...b, stand: 'sicher', summe: 7 }]).summe, 7);
});
