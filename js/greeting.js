/* Begrüßung beim Öffnen: Einstein miaut und sagt „Willkommen“.
   Browser erlauben Ton oft erst nach einem Fingertipp. Dann läuft die Begrüßung
   stumm, und das Miauen kommt beim ersten Tippen. */
import { $, store } from './util.js';
import { prefs } from './state.js';

const NAME = 'fk-name';
const box = $('#hello');
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** Name für die nächste Begrüßung merken: Beim Öffnen sind die Daten noch nicht geladen. */
export const rememberName = (name) => { if (name && store.get(NAME) !== name) store.set(NAME, name); };

/* ---------- Ton ---------- */
let ctx = null;
let meow = null;
async function prepare() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  ctx = new Ctx();
  meow = await ctx.decodeAudioData(await (await fetch('media/miau.mp3')).arrayBuffer());
}
function playMeow() {
  const source = ctx.createBufferSource();
  source.buffer = meow; source.connect(ctx.destination); source.start();
}
/** Drei weiche Töne aufwärts. */
function playChime() {
  [523.25, 659.25, 783.99].forEach((frequency, i) => {
    const t = ctx.currentTime + i * 0.13;
    const tone = ctx.createOscillator(); const volume = ctx.createGain();
    tone.type = 'triangle'; tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0, t); volume.gain.linearRampToValueAtTime(0.13, t + 0.02); volume.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    tone.connect(volume).connect(ctx.destination); tone.start(t); tone.stop(t + 0.75);
  });
}
/** Spricht mit der eingebauten deutschen Stimme des Geräts, falls es eine gibt. */
function speak(text) {
  const voice = window.speechSynthesis?.getVoices().find((v) => /^de/i.test(v.lang));
  if (!voice) return;
  const words = new window.SpeechSynthesisUtterance(text);
  Object.assign(words, { voice, lang: voice.lang, pitch: 1.7, rate: 1.05, volume: 0.9 });
  window.speechSynthesis.speak(words);
}
const audible = () => Boolean(prefs.sound && meow && ctx.state === 'running');

/* ---------- Ablauf ---------- */
const mouth = (open) => box.classList.toggle('open', open);
let turn = 0; // zählt die Durchläufe: Nur der neueste darf die Begrüßung schließen
function close() {
  if (box.classList.contains('bye')) return;
  turn += 1;
  box.classList.add('bye');
  setTimeout(() => { box.hidden = true; }, 350);
}
async function perform(text) {
  const mine = turn += 1;
  const sound = audible();
  // Im echten Miauen wird erst gebrummelt, dann geht der Mund weit auf
  const steps = [
    [330, () => mouth(true)],
    [720, () => { mouth(false); box.classList.add('say'); if (sound) { playChime(); speak(text); } }],
    ...[0, 1, 2].flatMap(() => [[130, () => mouth(true)], [130, () => mouth(false)]]),
    [700, close],
  ];
  if (sound) playMeow();
  for (const [ms, step] of steps) { await wait(ms); if (mine !== turn) return; step(); }
}

export async function greet() {
  if (box.hidden) return; // index.html hat entschieden, dass jetzt keine Begrüßung kommt
  const name = store.get(NAME);
  const text = name ? `Willkommen, ${name}!` : 'Willkommen!';
  $('.hello-text', box).textContent = text;
  if (!prefs.sound) { box.addEventListener('click', close); perform(text); return; }

  window.speechSynthesis?.getVoices(); // lädt die Stimmen vor
  const ready = prepare().catch((e) => { console.warn('Ton nicht verfügbar', e); });
  await Promise.race([ready, wait(500)]);
  let heard = audible();
  const onTap = async () => {
    if (heard || !ctx) { close(); return; }
    heard = true;
    await ctx.resume().catch(() => {}); // muss direkt aus dem Fingertipp kommen
    await ready;
    if (!audible()) close();
    else if (box.classList.contains('bye')) playMeow();
    else perform(text);
  };
  box.addEventListener('click', onTap);
  const firstTap = (e) => { if (!box.contains(e.target) && !heard) onTap(); };
  addEventListener('click', firstTap, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', firstTap, { capture: true }), 15000);
  perform(text);
}
