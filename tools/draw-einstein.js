/* Baut Einstein, das Maskottchen, und die App-Symbole aus zwei freigestellten Fotos des
   echten Katers (tools/einstein/). Die Fotos bleiben unverändert, nur die Goldkette wird
   dazugezeichnet.

   node tools/draw-einstein.js [Ausgabeordner]      (braucht Playwright) */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.join(import.meta.dirname, '..');
const out = process.argv[2] || null;
const target = (rel) => (out ? path.join(out, path.basename(rel)) : path.join(root, rel));

/* Lage der Augen in Bildpunkten. Darüber werden beide Fotos deckungsgleich gelegt,
   damit beim Miauen nur das Maul springt. */
const PHOTOS = {
  zu: { eyes: [[334, 417], [557, 412]] },
  auf: { eyes: [[329, 300], [532, 294]] },
};

/** Läuft im Browser. @param {{ width: number, height: number, unit: number, face: number[], src: string, eyes: number[][], background?: boolean, type: string }} o
 *  face: Punkt zwischen den Augen, unit: Bildbreite, auf die sich die Größe bezieht */
async function draw(o) {
  const canvas = document.createElement('canvas');
  canvas.width = o.width; canvas.height = o.height;
  const c = canvas.getContext('2d');
  c.lineCap = c.lineJoin = 'round';
  c.imageSmoothingQuality = 'high';
  const img = new window.Image(); img.src = o.src; await img.decode();
  if (o.background) { const g = c.createLinearGradient(0, 0, 0, o.height); g.addColorStop(0, '#46a2ff'); g.addColorStop(1, '#0a5be0'); c.fillStyle = g; c.fillRect(0, 0, o.width, o.height); }

  // Kater und Kette entstehen in einem Feld von 1024 × 1024 mit den Augen auf (512, 410)
  const layer = document.createElement('canvas'); layer.width = layer.height = 2048;
  const l = layer.getContext('2d'); l.scale(2, 2); l.lineCap = l.lineJoin = 'round'; l.imageSmoothingQuality = 'high';
  const [[ax, ay], [bx, by]] = o.eyes;
  const scale = 252 / Math.hypot(bx - ax, by - ay);
  l.save(); l.translate(512, 410); l.rotate(-Math.atan2(by - ay, bx - ax)); l.scale(scale, scale); l.drawImage(img, -(ax + bx) / 2, -(ay + by) / 2); l.restore();

  /* ---------- Goldkette mit Anhänger ---------- */
  const chain = document.createElement('canvas'); chain.width = chain.height = 2048;
  const k = chain.getContext('2d'); k.scale(2, 2); k.lineCap = k.lineJoin = 'round';
  const gold = (x0, y0, x1, y1) => { const g = k.createLinearGradient(x0, y0, x1, y1); [[0, '#fff2bd'], [0.3, '#f2c14b'], [0.62, '#b97a14'], [0.8, '#e2a932'], [1, '#ffe59a']].forEach(([p, v]) => g.addColorStop(p, v)); return g; };
  const [cx, cy, rx, ry] = [508, 676, 236, 128]; const links = 30;
  for (let i = 0; i <= links; i += 1) {
    const a = Math.PI * (1 - i / links);
    k.save(); k.translate(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry); k.rotate(Math.atan2(-Math.cos(a) * ry, Math.sin(a) * rx) + (i % 2 ? 0.3 : -0.3));
    k.strokeStyle = '#7d4f08'; k.lineWidth = 9.5; k.beginPath(); k.ellipse(0, 0, 14, 8.5, 0, 0, Math.PI * 2); k.stroke();
    k.strokeStyle = gold(-14, -12, 14, 12); k.lineWidth = 7.5; k.stroke(); k.restore();
  }
  const py = cy + ry + 56; const disc = (r, style) => { k.fillStyle = style; k.beginPath(); k.arc(cx, py, r, 0, Math.PI * 2); k.fill(); };
  disc(58, '#7d4f08'); disc(56, gold(cx - 50, py - 54, cx + 50, py + 54)); disc(46, gold(cx + 44, py + 50, cx - 44, py - 48));
  k.font = '800 68px Inter, Helvetica, Arial, sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle';
  k.fillStyle = '#6f4506'; k.fillText('€', cx, py + 5); k.fillStyle = '#ffeeb0'; k.fillText('€', cx - 1.5, py + 3);
  // Die Enden verschwinden im Fell
  k.globalCompositeOperation = 'destination-out'; const ends = k.createLinearGradient(0, cy + 10, 0, cy + 62); ends.addColorStop(0, '#000'); ends.addColorStop(1, 'rgba(0,0,0,0)'); k.fillStyle = ends; k.fillRect(0, 0, 1024, cy + 62);
  l.shadowColor = 'rgba(25,20,40,.55)'; l.shadowBlur = 18; l.shadowOffsetY = 10; l.drawImage(chain, 0, 0, 1024, 1024); l.shadowColor = 'transparent';

  // Unten und an den Seiten weich auslaufen
  l.globalCompositeOperation = 'destination-out';
  for (const [x0, y0, x1, y1] of o.fade || []) { const g = l.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000'); l.fillStyle = g; l.fillRect(0, 0, 1024, 1024); }

  const s = o.unit / 1024;
  c.drawImage(layer, o.face[0] - 512 * s, o.face[1] - 410 * s, o.unit, o.unit);
  return canvas.toDataURL(o.type, 0.88);
}

const FADE = [[0, 890, 0, 1012], [60, 0, 0, 0], [964, 0, 1024, 0]];
const icon = (size, zoom, photo = 'zu') => ({ photo, width: size, height: size, unit: size * zoom, face: [size / 2, size * 0.43], background: true, type: 'image/png' });
const figure = (photo) => ({ photo, width: 720, height: 720, unit: 720, face: [360, 720 * 0.4], fade: FADE, type: 'image/webp' });
/* Startbilder: Das zeigt iOS, während die App lädt. Gesicht an derselben Stelle und gleich
   groß wie in der Begrüßung (.hello in styles.css). [Breite, Höhe, Pixeldichte, Statusleiste] */
const DEVICES = [
  [375, 667, 2, 20], [375, 812, 3, 44], [414, 896, 2, 48], [414, 896, 3, 44], [390, 844, 3, 47], [428, 926, 3, 47],
  [393, 852, 3, 59], [430, 932, 3, 59], [402, 874, 3, 62], [440, 956, 3, 62], [420, 912, 3, 68],
  ...[[744, 1133], [768, 1024], [810, 1080], [820, 1180], [834, 1112], [834, 1194], [834, 1210], [1024, 1366], [1032, 1376]].map(([w, h]) => [w, h, 2, 24]),
];
const startImages = DEVICES.flatMap(([w, h, dpr, bar]) => (w > 700 ? [[w, h], [h, w]] : [[w, h]]).map(([vw, vh]) => {
  const height = vh - bar;
  const unit = Math.min(vw, height * 0.62, 560);
  const y = bar + height * 0.44;
  return {
    place: [y, unit, vh].map((v) => Number(v.toFixed(2))).join(' '), // liest index.html, damit die Begrüßung genau hier anschließt
    file: `icons/start/${vw * dpr}x${vh * dpr}.jpg`,
    media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: ${vw < vh ? 'portrait' : 'landscape'})`,
    job: { photo: 'zu', width: vw * dpr, height: vh * dpr, unit: unit * dpr, face: [(vw * dpr) / 2, y * dpr], fade: FADE, background: true, type: 'image/jpeg' },
  };
}));
const JOBS = {
  'icons/icon-512.png': icon(512, 1.06),
  'icons/icon-192.png': icon(192, 1.06),
  'icons/apple-touch-icon.png': icon(180, 1.06),
  'icons/icon-maskable-512.png': icon(512, 0.95),
  'media/einstein-spricht.png': icon(192, 1.06, 'auf'),
  'media/einstein-zu.webp': figure('zu'),
  'media/einstein-auf.webp': figure('auf'),
  ...Object.fromEntries(startImages.map((x) => [x.file, x.job])),
};
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [file, { photo, ...job }] of Object.entries(JOBS)) {
    const src = `data:image/webp;base64,${fs.readFileSync(path.join(root, 'tools/einstein', `${photo}.webp`)).toString('base64')}`;
    const data = await page.evaluate(draw, { ...job, src, eyes: PHOTOS[photo].eyes });
    fs.writeFileSync(target(file), Buffer.from(data.split(',')[1], 'base64'));
  }
  await browser.close();
  if (out) return;
  const index = path.join(root, 'index.html');
  const links = startImages.map((x) => `<link rel="apple-touch-startup-image" href="${x.file}" media="${x.media}" data-face="${x.place}">\n`).join('');
  fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace(/(<!-- Startbilder .*-->\n)[^]*?(<!-- Ende Startbilder -->)/, `$1${links}$2`));
})();
