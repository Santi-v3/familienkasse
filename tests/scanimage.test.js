import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clean, contrast } from '../js/scanimage.js';

const W = 400; const H = 500;
/** Ein Zettel auf einem braunen Tisch. `ink` und `light` bestimmen Schrift und Beleuchtung je Stelle. */
function photo({ ink = 60, light = () => 1 } = {}) {
  const px = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const paper = x > 60 && x < 340 && y > 60 && y < 440;
    const text = paper && isText(x, y);
    const color = paper ? [text ? ink : 240, text ? ink : 238, text ? ink : 230] : [112 + ((x * 7 + y * 13) % 17), 84, 62];
    color.forEach((c, k) => { px[(y * W + x) * 4 + k] = c * light(x); });
  }
  return px;
}
const isText = (x, y) => x > 100 && x < 300 && y > 100 && y < 400 && y % 24 < 4 && x % 9 < 6;
/** Mittlere Helligkeit von Schrift, Papier und Tisch nach dem Reinigen. */
function parts(px) {
  const avg = (is) => { let s = 0; let n = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (is(x, y)) { s += px[(y * W + x) * 4]; n++; } return Math.round(s / n); };
  return { text: avg((x, y) => isText(x, y) && y % 24 === 2 && x % 9 > 1 && x % 9 < 4), paper: avg((x, y) => x > 90 && x < 310 && y > 90 && y < 410 && y % 24 > 9 && y % 24 < 20), table: avg((x) => x < 40 || x > 360) };
}

for (const [name, options] of [['gutes Foto', {}], ['blasse Schrift', { ink: 200 }], ['halb im Schatten', { light: (x) => 1 - 0.6 / (1 + Math.exp((200 - x) / 14)) }]]) {
  test(`Reinigen, ${name}: Schrift schwarz, Papier und Tisch weiß`, () => {
    const px = photo(options);
    clean(px, W, H);
    const p = parts(px);
    assert.ok(p.text < 90, `Schrift ${p.text}`);
    assert.ok(p.paper > 235, `Papier ${p.paper}`);
    assert.ok(p.table > 245, `Tisch ${p.table}`);
  });
}

test('Kontrast macht das Bild grau und kräftiger', () => {
  const px = new Uint8ClampedArray([200, 200, 200, 255, 60, 60, 60, 255]);
  contrast(px);
  assert.deepEqual([...px], [255, 255, 255, 255, 20, 20, 20, 255]);
});
