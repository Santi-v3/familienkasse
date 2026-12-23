/**
 * Macht aus dem Handyfoto eines Kassenbons ein Bild, das die Texterkennung gut lesen kann:
 * Der Tisch drumherum verschwindet, Schatten, Falten und Flecken werden herausgerechnet, blasse Schrift wird dunkel.
 * Gerechnet wird Pixel für Pixel statt mit Canvas-Filtern, denn die kennt Safari erst seit Kurzem.
 */

/** Teilt das Bild in Kästchen und ruft für jedes `fn(Spalte, Zeile, besuche)` auf. */
function cells(w, h, size, fn) {
  const cols = Math.ceil(w / size); const rows = Math.ceil(h / size);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    fn(r * cols + c, (visit) => {
      const yEnd = Math.min(h, (r + 1) * size); const xEnd = Math.min(w, (c + 1) * size);
      for (let y = r * size; y < yEnd; y++) for (let x = c * size; x < xEnd; x++) visit(y * w + x);
    });
  }
  return { cols, rows, size };
}
const hist = new Uint32Array(256);
/** Wert, unter dem der Anteil `q` der gezählten Pixel liegt. */
function quantile(count, q) {
  let left = count * q;
  for (let v = 0; v < 256; v++) { left -= hist[v]; if (left < 0) return v; }
  return 255;
}

/**
 * Wo liegt das Papier? Von der hellsten Stelle in der Mitte aus wächst die Fläche, bis Helligkeit oder Farbe springt.
 * Schatten verlaufen weich und gehören dazu.
 * @returns {Uint8Array}  1 für Papier, je Pixel
 */
function findPaper(gray, rgba, w, h) {
  const level = []; const tint = [];
  const { cols, rows, size } = cells(w, h, Math.max(8, Math.round(Math.min(w, h) / 80)), (cell, each) => {
    hist.fill(0);
    let n = 0; let color = 0;
    each((i) => { hist[gray[i]]++; n++; const p = i * 4; const max = Math.max(rgba[p], rgba[p + 1], rgba[p + 2], 1); color += (max - Math.min(rgba[p], rgba[p + 1], rgba[p + 2])) / max; });
    level[cell] = quantile(n, 0.6) + 1; tint[cell] = color / n;
  });
  const near = (cell) => { const c = cell % cols; return [c > 0 && cell - 1, c < cols - 1 && cell + 1, cell >= cols && cell - cols, cell < cols * (rows - 1) && cell + cols].filter((x) => x !== false); };
  const grow = (start, joins) => {
    const found = new Uint8Array(cols * rows); const todo = start.filter((x) => { found[x] = 1; return true; });
    while (todo.length) { const a = todo.pop(); for (const b of near(a)) if (!found[b] && joins(a, b)) { found[b] = 1; todo.push(b); } }
    return found;
  };
  let seed = 0;
  for (let r = Math.floor(rows * 0.25); r < rows * 0.75; r++) for (let c = Math.floor(cols * 0.25); c < cols * 0.75; c++) if (!seed || level[r * cols + c] > level[seed]) seed = r * cols + c;
  const soft = []; // Helligkeit und Farbe, die sich nur langsam mitändern: An der Papierkante gäbe es sonst einen Schleichweg über halb bedeckte Kästchen
  soft[seed] = [level[seed], tint[seed]];
  const paper = grow([seed], (a, b) => {
    const [light, color] = soft[a];
    if (Math.min(light, level[b]) / Math.max(light, level[b]) < 0.58 || Math.abs(tint[b] - color) > 0.12) return false;
    soft[b] = [(light + level[b]) / 2, color * 0.9 + tint[b] * 0.1];
    return true;
  });
  // Eingeschlossene Stellen wie Kaffeeflecken gehören dazu: alles, was vom Bildrand aus nicht erreichbar ist
  const edge = [...level.keys()].filter((x) => !paper[x] && near(x).length < 4);
  const outside = grow(edge, (a, b) => !paper[b]);
  const inside = [...level.keys()].map((x) => !outside[x]);
  const out = new Uint8Array(w * h);
  const enough = inside.filter(Boolean).length > inside.length * 0.12;
  cells(w, h, size, (cell, each) => {
    const c = cell % cols; const r = (cell - c) / cols;
    let ok = true; // am Rand ein Kästchen weglassen, dort ist die Papierkante
    for (let y = Math.max(0, r - 1); y <= Math.min(rows - 1, r + 1); y++) for (let x = Math.max(0, c - 1); x <= Math.min(cols - 1, c + 1); x++) ok &&= inside[y * cols + x];
    if (ok || !enough) each((i) => { out[i] = 1; });
  });
  return out;
}

/** Für jedes Kästchen ein Quantil der Papierpixel, mit den Nachbarn gemittelt und weich ablesbar. */
function map(gray, paper, w, h, wanted, q) {
  const raw = [];
  const { cols, rows, size } = cells(w, h, wanted, (cell, each) => {
    hist.fill(0);
    let n = 0;
    each((i) => { if (paper[i]) { hist[gray[i]]++; n++; } });
    raw[cell] = n > 20 ? quantile(n, q) : null;
  });
  const out = raw.map((own, cell) => {
    const c = cell % cols; const r = (cell - c) / cols;
    let sum = 0; let n = 0;
    for (let y = Math.max(0, r - 1); y <= Math.min(rows - 1, r + 1); y++) for (let x = Math.max(0, c - 1); x <= Math.min(cols - 1, c + 1); x++) { const v = raw[y * cols + x]; if (v !== null) { sum += v; n++; } }
    return n ? sum / n : 0;
  });
  return (x, y) => {
    const fx = Math.max(0, Math.min(cols - 1, x / size - 0.5)); const fy = Math.max(0, Math.min(rows - 1, y / size - 0.5));
    const x0 = Math.floor(fx); const y0 = Math.floor(fy); const x1 = Math.min(cols - 1, x0 + 1); const y1 = Math.min(rows - 1, y0 + 1);
    const top = out[y0 * cols + x0] * (1 - fx + x0) + out[y0 * cols + x1] * (fx - x0);
    const low = out[y1 * cols + x0] * (1 - fx + x0) + out[y1 * cols + x1] * (fx - x0);
    return top * (1 - fy + y0) + low * (fy - y0);
  };
}

/** Bildrauschen glätten: jeder Pixel wird der Mittelwert mit seinen Nachbarn. */
function smooth(gray, w, h) {
  const src = gray.slice();
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    gray[i] = (4 * src[i] + 2 * (src[i - 1] + src[i + 1] + src[i - w] + src[i + w]) + src[i - w - 1] + src[i - w + 1] + src[i + w - 1] + src[i + w + 1]) / 16;
  }
}

/** Papier wird weiß, Schrift schwarz, überall gleich. Verändert `rgba` direkt. */
export function clean(rgba, w, h) {
  const gray = new Uint8Array(w * h);
  // Rot zählt am meisten: Kaffeeflecken sind darin fast so hell wie Papier
  for (let i = 0; i < gray.length; i++) gray[i] = 0.75 * rgba[i * 4] + 0.2 * rgba[i * 4 + 1] + 0.05 * rgba[i * 4 + 2];
  smooth(gray, w, h);
  const paper = findPaper(gray, rgba, w, h);
  const side = Math.min(w, h);
  const white = map(gray, paper, w, h, Math.max(16, Math.round(side / 60)), 0.65);
  const ink = map(gray, paper, w, h, Math.max(48, Math.round(side / 12)), 0.03);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let v = 255;
    if (paper[i]) {
      const top = white(x, y);
      const dark = (top - gray[i]) / Math.max(top * 0.12, top - ink(x, y)); // 0 = Papier, 1 = Schrift
      v = 255 * Math.max(0, Math.min(1, 1 - (dark - 0.25) / 0.5));
    }
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v;
  }
}

/** Für gute Fotos reicht Schwarz-Weiß mit etwas mehr Kontrast. */
export function contrast(rgba) {
  for (let p = 0; p < rgba.length; p += 4) {
    const gray = 0.21 * rgba[p] + 0.72 * rgba[p + 1] + 0.07 * rgba[p + 2];
    rgba[p] = rgba[p + 1] = rgba[p + 2] = 1.05 * Math.max(0, Math.min(255, (gray - 127.5) * 1.6 + 127.5));
  }
}

/**
 * @param {(rgba: Uint8ClampedArray, w: number, h: number) => void} prepare  `contrast` oder `clean`
 * @param {number} turn  Vierteldrehungen im Uhrzeigersinn
 */
export async function readable(blob, prepare, turn = 0) {
  const bmp = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = turn % 2 ? bmp.height : bmp.width;
  canvas.height = turn % 2 ? bmp.width : bmp.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turn * Math.PI) / 2);
  ctx.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
  bmp.close?.();
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  prepare(image.data, canvas.width, canvas.height);
  ctx.putImageData(image, 0, 0);
  return new Promise((done) => canvas.toBlob((b) => done(b || blob), 'image/png'));
}
