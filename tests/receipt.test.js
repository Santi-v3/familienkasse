import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReceipt } from '../js/receipt.js';

const REWE = `REWE Markt GmbH
Hauptstr. 12, 10115 Berlin
EUR
MILCH 3,5% 1L        1,19 B
VOLLKORNBROT         2,49 B
BANANEN              1,79 B
SPUELMITTEL          1,95 A
PFAND                0,25 A
--------------------------
SUMME           EUR  7,67
Geg. Girocard   EUR  7,67
Datum: 21.12.26 18:04 Bon-Nr. 4711
Mwst 7%  0,34`;

test('typischer REWE-Bon', () => {
  const r = parseReceipt(REWE);
  assert.equal(r.haendler, 'REWE');
  assert.equal(r.kategorie, 'lebensmittel');
  assert.equal(r.summe, 7.67);
  assert.equal(r.datum, '2026-12-21');
  assert.equal(r.hinweis, 'Mit Karte bezahlt');
  assert.deepEqual(r.positionen.map((p) => p.name), ['MILCH 3,5% 1L', 'VOLLKORNBROT', 'BANANEN', 'SPUELMITTEL', 'PFAND']);
  assert.equal(Math.round(r.positionen.reduce((s, p) => s + p.preis, 0) * 100), 767);
});

test('Tankstelle mit "zu zahlen" und Barzahlung', () => {
  const r = parseReceipt(`ARAL Station Musterstadt\nSuper E10 42,13 l\nBetrag  74,99\nZu zahlen 74,99 EUR\nGegeben BAR 80,00\nRückgeld 5,01\n03.11.2026`);
  assert.equal(r.haendler, 'Aral');
  assert.equal(r.kategorie, 'mobilitaet');
  assert.equal(r.summe, 74.99);
  assert.equal(r.datum, '2026-11-03');
  assert.equal(r.hinweis, 'Bar bezahlt');
});

test('unlesbares Bild ergibt Fehler', () => {
  assert.deepEqual(parseReceipt('Hallo Welt\nkeine Zahlen'), { fehler: 'kein Betrag' });
});

test('ungültiges Datum wird ignoriert', () => {
  assert.equal(parseReceipt('Laden\nSumme 5,00\n31.02.2026').datum, null);
});
