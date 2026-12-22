// Nimmt media/video.html als Video auf und wandelt es in media/anleitung.mp4 um.
// Voraussetzungen: Playwright und ffmpeg. Aufruf (Server muss laufen):
//   python3 -m http.server 8765 &  node tools/record-video.js
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = mkdtempSync(join(tmpdir(), 'fk-video-'));
const size = { width: 540, height: 960 };
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: size, recordVideo: { dir, size } });
const page = await context.newPage();
await page.goto('http://localhost:8765/media/video.html');
await page.waitForTimeout(24700); // zwei Durchläufe à 12 s
await context.close();
await browser.close();
const webm = join(dir, readdirSync(dir).find((f) => f.endsWith('.webm')));
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '0.6', '-i', webm, '-t', '24', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '28', '-preset', 'slow', '-movflags', '+faststart', '-an', 'media/anleitung.mp4']);
console.log('media/anleitung.mp4 geschrieben');
