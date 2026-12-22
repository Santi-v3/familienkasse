/* Baut Einstein, das Maskottchen: alle Posen und die App-Symbole.
   Grundlage sind zwei freigestellte Fotos des echten Katers (tools/einstein/),
   Brille, Goldkette, Goldzahn und Geldscheine werden dazugezeichnet.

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

/* Beide Fotos: Lage der Augen und des Zahns in Bildpunkten. Über die Augen werden
   sie deckungsgleich gelegt, damit beim Sprechen nur das Maul springt. */
const PHOTOS = {
  zu: { eyes: [[334, 417], [557, 412]], tooth: [494, 602, 23, 42], grow: 1 },
  auf: { eyes: [[329, 300], [532, 294]], tooth: [473, 438, 22, 46], grow: 1.09 },
};

/** Läuft im Browser. @param {{ size: number, src: string, photo: object, glasses: string, background?: boolean, zoom?: number, props?: boolean, type: string }} o */
async function draw(o) {
  const canvas = document.createElement('canvas');
  const work = Math.max(o.size, 1024);
  canvas.width = canvas.height = work;
  const c = canvas.getContext('2d');
  c.scale(work / 1024, work / 1024);
  c.lineCap = c.lineJoin = 'round';
  c.imageSmoothingQuality = 'high';
  const img = new window.Image(); img.src = o.src; await img.decode();

  const gold = (x0, y0, x1, y1) => { const g = c.createLinearGradient(x0, y0, x1, y1); [[0, '#fff3b0'], [0.35, '#ffcf3f'], [0.7, '#e89f12'], [1, '#ffdf70']].forEach(([p, v]) => g.addColorStop(p, v)); return g; };
  const blob = (x, y, rx, ry, color, rot = 0) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); c.fill(); };
  const shadow = (color, blur, y = 0) => { c.shadowColor = color; c.shadowBlur = blur; c.shadowOffsetY = y; };
  const noShadow = () => shadow('transparent', 0);
  const star = (x, y, r) => { c.fillStyle = '#fff'; c.beginPath(); for (let i = 0; i < 8; i += 1) { const a = (i * Math.PI) / 4; const q = i % 2 ? r * 0.2 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); c.fill(); };

  function note(x, y, angle, scale = 1) {
    c.save(); c.translate(x, y); c.rotate(angle); c.scale(scale, scale);
    c.shadowColor = 'rgba(0,30,20,.28)'; c.shadowBlur = 10; c.shadowOffsetY = 4;
    const g = c.createLinearGradient(-60, 0, 60, 0); g.addColorStop(0, '#2fae62'); g.addColorStop(1, '#6fdc8f'); c.fillStyle = g;
    c.beginPath(); c.roundRect(-62, -250, 124, 250, 12); c.fill(); c.shadowColor = 'transparent';
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 5; c.beginPath(); c.roundRect(-49, -237, 98, 224, 7); c.stroke();
    blob(0, -150, 35, 35, 'rgba(255,255,255,.92)');
    c.fillStyle = '#1b7f45'; c.font = '800 50px Inter, Helvetica, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('€', 0, -148);
    c.restore();
  }

  if (o.background) {
    const g = c.createLinearGradient(0, 0, 0, 1024); g.addColorStop(0, '#46a2ff'); g.addColorStop(1, '#0a5be0'); c.fillStyle = g; c.fillRect(0, 0, 1024, 1024);
    const light = c.createRadialGradient(512, 420, 0, 512, 420, 620); light.addColorStop(0, 'rgba(160,215,255,.5)'); light.addColorStop(1, 'rgba(160,215,255,0)'); c.fillStyle = light; c.fillRect(0, 0, 1024, 1024);
  }
  const zoom = o.zoom || 1;
  c.translate(512, 1024); c.scale(zoom, zoom); c.translate(-512, -1024);

  /* ---------- Kater ---------- */
  const EYES = [[374, 440], [634, 440]]; // Zielpunkte
  const [[ax, ay], [bx, by]] = o.photo.eyes;
  const scale = (260 / Math.hypot(bx - ax, by - ay)) * o.photo.grow; // auf dem zweiten Foto ist der Kopf weiter weg
  c.save();
  c.translate(504, 440); c.rotate(-Math.atan2(by - ay, bx - ax)); c.scale(scale, scale); c.translate(-(ax + bx) / 2, -(ay + by) / 2);
  c.filter = 'brightness(1.1)'; c.drawImage(img, 0, 0); c.filter = 'none';
  const [tx, ty, tw, th] = o.photo.tooth; // Goldzahn
  shadow('rgba(50,30,20,.5)', 5);
  c.fillStyle = gold(tx - tw / 2, ty, tx + tw / 2, ty + th);
  c.beginPath(); c.moveTo(tx - tw / 2, ty); c.lineTo(tx + tw / 2, ty); c.quadraticCurveTo(tx + tw * 0.4, ty + th * 0.7, tx, ty + th); c.quadraticCurveTo(tx - tw * 0.4, ty + th * 0.7, tx - tw / 2, ty); c.fill(); noShadow();
  star(tx + tw * 0.55, ty + th * 0.2, 12);
  c.restore();

  if (!o.background) { // Fell läuft am rechten Bildrand weich aus statt gerade abzubrechen
    const right = 512 + 512 / zoom; const fade = c.createLinearGradient(right - 70, 0, right, 0); fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, '#000');
    c.globalCompositeOperation = 'destination-out'; c.fillStyle = fade; c.fillRect(right - 70, -200, 80, 1300); c.globalCompositeOperation = 'source-over';
  }

  /* ---------- Goldbrille ---------- */
  const frame = (width, style) => {
    c.strokeStyle = style; c.lineWidth = width;
    for (const [x, y] of EYES) { c.beginPath(); c.arc(x, y, 101, 0, Math.PI * 2); c.stroke(); }
    c.beginPath(); c.moveTo(473, 420); c.quadraticCurveTo(504, 394, 535, 420); c.moveTo(275, 422); c.lineTo(226, 402); c.moveTo(733, 422); c.lineTo(782, 402); c.stroke();
  };
  for (const [x, y] of EYES) {
    const dark = c.createLinearGradient(x, y - 100, x, y + 100); dark.addColorStop(0, '#0b0f1c'); dark.addColorStop(1, '#2c3a5e');
    blob(x, y, 100, 100, o.glasses === 'sonne' ? dark : 'rgba(255,255,255,.07)');
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 10; c.beginPath(); c.arc(x, y, 80, Math.PI * 1.08, Math.PI * 1.34); c.stroke();
  }
  shadow('rgba(60,60,90,.45)', 14, 7); frame(24, '#a86f06'); noShadow(); frame(17, gold(240, 330, 770, 550));

  /* ---------- Goldkette mit Anhänger ---------- */
  const [cx, cy, rx, ry] = [500, 742, 262, 116]; const links = 19;
  for (let i = 0; i <= links; i += 1) {
    const a = Math.PI * (0.97 - (i / links) * 0.94);
    c.save(); c.translate(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry); c.rotate(Math.atan2(-Math.cos(a) * ry, Math.sin(a) * rx) + (i % 2 ? 0.25 : -0.25));
    shadow('rgba(50,45,40,.5)', 10, 6); c.strokeStyle = '#a86f06'; c.lineWidth = 17; c.beginPath(); c.ellipse(0, 0, 22, 14, 0, 0, Math.PI * 2); c.stroke(); noShadow();
    c.strokeStyle = gold(-24, -18, 24, 18); c.lineWidth = 12; c.stroke(); c.restore();
  }
  const py = cy + ry + 52;
  shadow('rgba(50,45,40,.5)', 16, 8); blob(cx, py, 76, 76, '#a86f06'); noShadow();
  blob(cx, py - 2, 70, 70, gold(cx - 62, py - 66, cx + 63, py + 64)); c.strokeStyle = 'rgba(168,111,6,.65)'; c.lineWidth = 5; c.beginPath(); c.arc(cx, py - 2, 56, 0, Math.PI * 2); c.stroke();
  c.fillStyle = '#93600a'; c.font = '900 86px Inter, Helvetica, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('€', cx - 1, py + 3);
  star(cx + 50, py - 48, 24);

  if (o.props) for (let i = 0; i < 5; i += 1) note(828, 1076, -0.62 + i * 0.29, 1.22);

  if (work === o.size) return canvas.toDataURL(o.type, 0.86);
  const small = document.createElement('canvas'); small.width = small.height = o.size;
  const sc = small.getContext('2d'); sc.imageSmoothingQuality = 'high'; sc.drawImage(canvas, 0, 0, o.size, o.size);
  return small.toDataURL(o.type, 0.86);
}

const icon = { photo: 'zu', glasses: 'klar', background: true, props: true, zoom: 1, type: 'image/png' };
const figure = { photo: 'zu', glasses: 'klar', size: 640, zoom: 0.94, type: 'image/webp' };
const JOBS = {
  'icons/icon-512.png': { ...icon, size: 512 },
  'icons/icon-192.png': { ...icon, size: 192 },
  'icons/apple-touch-icon.png': { ...icon, size: 180 },
  'icons/icon-maskable-512.png': { ...icon, size: 512, zoom: 0.8 },
  'media/einstein-cool.webp': { ...figure, props: true },
  'media/einstein-spricht.webp': { ...figure, photo: 'auf', props: true },
  'media/einstein-froh.webp': { ...figure, glasses: 'sonne', props: true },
  'media/einstein-streng.webp': figure,
};
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [file, job] of Object.entries(JOBS)) {
    const src = `data:image/webp;base64,${fs.readFileSync(path.join(root, 'tools/einstein', `${job.photo}.webp`)).toString('base64')}`;
    const data = await page.evaluate(draw, { ...job, src, photo: PHOTOS[job.photo] });
    fs.writeFileSync(target(file), Buffer.from(data.split(',')[1], 'base64'));
  }
  await browser.close();
})();
