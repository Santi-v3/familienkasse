/* Begrüßung beim Öffnen: Einstein erscheint groß in der Mitte (wie auf dem App-Symbol),
   miaut, und dann kommt „Willkommen“ mit dem, was seit dem letzten Besuch passiert ist.
   Browser erlauben Ton oft erst nach einem Fingertipp. Dann wartet Einstein kurz darauf. */
import { $, store } from './util.js';
import { prefs, state } from './state.js';
import { playStory } from './story.js';
import { reset, slideOut } from './swipe.js';
import { holdToClap, loadClap } from './clap.js';

const NAME = 'fk-name';
const AWAY = 30 * 60000; // so lange muss die App im Hintergrund gewesen sein, um neu zu begrüßen
const box = $('#hello');
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** Name für die nächste Begrüßung merken: Beim Öffnen sind die Daten noch nicht geladen. */
export const rememberName = (name) => { if (name && store.get(NAME) !== name) store.set(NAME, name); };
export const greeted = () => box.hidden;

/* ---------- Ton ---------- */
let ctx = null;
let meow = null;
let ready = null;
const prepare = () => { ready ??= loadSound().catch((e) => { console.warn('Ton nicht verfügbar', e); }); return ready; };
async function loadSound() {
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
/** Klatschen: ein kurzes Rauschen und darunter ein dumpfer Schlag. */
function playClap() {
  const t = ctx.currentTime;
  const noise = ctx.createBuffer(1, ctx.sampleRate * 0.12, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 4;
  const source = ctx.createBufferSource(); const filter = ctx.createBiquadFilter(); const volume = ctx.createGain();
  source.buffer = noise; filter.type = 'bandpass'; filter.frequency.value = 1500; filter.Q.value = 0.7; volume.gain.value = 0.9;
  source.connect(filter).connect(volume).connect(ctx.destination); source.start(t);
  const thump = ctx.createOscillator(); const low = ctx.createGain();
  thump.frequency.setValueAtTime(190, t); thump.frequency.exponentialRampToValueAtTime(70, t + 0.1);
  low.gain.setValueAtTime(0.5, t); low.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
  thump.connect(low).connect(ctx.destination); thump.start(t); thump.stop(t + 0.15);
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
let heard = false; // hat Einstein bei dieser Begrüßung schon hörbar miaut?
/** Tipp während der stummen Bewegung: das Miauen sofort nachholen. */
const catchUp = () => { if (audible() && !heard) { heard = true; playMeow(); } };
let tapped = catchUp;

/** Einmal miauen, mit passend geöffnetem Maul: erst brummeln, dann weit auf. */
async function meowOnce() {
  if (audible()) { heard = true; playMeow(); }
  await wait(330); mouth(true);
  await wait(720); mouth(false);
}
let talking = 0;
/** Maul bewegen, solange er etwas in der Sprechblase sagt. */
async function talk(length, delay = 0) {
  talking += 1; const mine = talking;
  await wait(delay);
  for (let i = 0; i < Math.max(3, Math.round(length / 4)); i += 1) {
    for (const open of [true, false]) {
      if (talking !== mine || box.hidden) return;
      mouth(open); await wait(open ? 170 : 110);
    }
  }
}
/** Muss direkt aus einem Fingertipp kommen, sonst bleibt der Ton gesperrt. */
async function unlock() {
  if (!prefs.sound || !ctx) return;
  await ctx.resume().catch(() => {});
  await ready;
}
let story = null;
let leaving = false;
/** In die App: Die Begrüßung gleitet nach oben weg wie ein Sperrbildschirm. */
async function close() {
  if (leaving) return;
  leaving = true;
  story?.stop();
  await slideOut(box, 'up');
  box.hidden = true; reset(box); clap.reset();
  leaving = false;
}
/** Sprechblase: kleine Zeile, darunter groß. */
function say(small, big) {
  const text = $('.hello-text', box);
  text.firstChild.data = small; text.lastChild.textContent = big;
}
// Wer nur tippt, spielt mit ihm; zwischendurch sagt er, wie es weitergeht
const TEASE = [['Zum Öffnen', 'festhalten!'], ['Huch,', 'daneben!'], ['Hihi,', 'das kitzelt!'], ['Fast!', 'Nochmal?'], ['Zum Öffnen', 'festhalten!'], ['Warte,', 'ich krieg dich!'], ['Zu flink', 'für mich!'], ['Na gut,', 'noch eins!']];
let teased = 0;
function tease() {
  const line = TEASE[teased % TEASE.length];
  say(...line);
  teased += 1;
  if (teased % 3 === 0 && audible()) meowOnce(); else talk(line.join(' ').length, 60);
}
const clap = holdToClap(box, $('.hello-go', box), {
  hold: () => { story?.stop(); talking += 1; mouth(false); },
  early: tease,
  hit: () => { if (audible()) playClap(); },
  done: close,
});
box.addEventListener('click', async (e) => {
  if (e.target.closest('.hello-go')) { unlock(); return; } // der Knopf wird gehalten, siehe clap.js
  const cat = e.target.closest('.hello-cat');
  const saying = box.classList.contains('say');
  const onward = e.target.closest('[data-act], a') || !box.classList.contains('card'); // sonst blättert man nur im Rückblick
  if (saying && !cat && onward) close();
  if (heard && !cat) return;
  await unlock();
  if (saying) meowOnce(); else tapped();
});

/** Anmeldung oder Störung: Dann darf die Begrüßung nicht davor stehen. */
const blocked = () => !$('#gate').hidden || !$('#rescue').hidden;
/** Noch keine Daten, z. B. bei sehr langsamem Internet: Der Knopf ist trotzdem da. */
const LATER = { html: '<p class="hello-since">Ich schaue noch nach, was neu ist …</p>', story: {}, sure: false };

/** @param {(final: boolean) => ({ html: string, story: object, sure: boolean } | null)} content  liefert den Inhalt, sobald die Daten da sind */
async function perform(content) {
  const name = store.get(NAME);
  const text = name ? `Willkommen, ${name}!` : 'Willkommen!';
  say('Willkommen', name || ''); teased = 0;
  heard = false;
  loadClap().catch(() => {}); // ohne Netz öffnet der Knopf einfach so
  if (prefs.sound) {
    window.speechSynthesis?.getVoices(); // lädt die Stimmen vor
    await Promise.race([prepare(), wait(500)]);
    if (ctx && !audible()) { // Ton noch gesperrt: kurz um einen Fingertipp bitten
      box.classList.add('ask');
      await Promise.race([new Promise((r) => { tapped = r; }), wait(3000)]);
      tapped = catchUp;
      box.classList.remove('ask');
    }
  }
  await meowOnce();
  await wait(250);
  box.classList.add('say'); clap.sit(); // Einstein setzt sich nach unten, daneben erscheint die Sprechblase
  if (audible()) { playChime(); speak(text); }
  talk(text.length, 500);

  await wait(1300);

  let news = null;
  for (let i = 0; i < 40 && !news; i += 1) { // höchstens 6 Sekunden auf frische Daten warten
    if (blocked()) { await wait(900); close(); return; } // nicht angemeldet: weiter zur Anmeldung
    news = content(i === 39);
    if (!news) await wait(150);
  }
  news ??= LATER;
  const open = () => !leaving && !box.hidden;
  const tell = async () => {
    $('.hello-news', box).innerHTML = news.html;
    box.classList.add('card');
    await wait(350);
    if (open()) story = playStory($('.hello-news', box), news.story);
  };
  await tell();
  while (open() && !news.sure) { // langsames Netz: erzählen, sobald die Daten da sind
    await wait(400);
    if (blocked()) { close(); return; }
    const next = content(news === LATER);
    if (next && open()) { story?.stop(); news = next; await tell(); }
  }
}

export function greet(content) {
  if (!box.hidden) perform(content); // index.html hat entschieden, dass jetzt begrüßt wird
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    const away = hiddenAt && Date.now() - hiddenAt > AWAY;
    if (!away || !prefs.einstein || !state.backend || !box.hidden || document.querySelector('dialog[open]')) return;
    box.className = 'hello'; box.hidden = false;
    perform(content);
  });
}
