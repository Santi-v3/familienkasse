/* Begrüßung beim Öffnen: Einstein erscheint groß in der Mitte (wie auf dem App-Symbol),
   miaut, und dann kommt „Willkommen“ mit dem, was seit dem letzten Besuch passiert ist.
   Browser erlauben Ton oft erst nach einem Fingertipp. Dann wartet Einstein kurz darauf. */
import { $, store } from './util.js';
import { prefs, state } from './state.js';
import { playStory } from './story.js';
import { reset, slideOut, swipe } from './swipe.js';

const NAME = 'fk-name';
const AWAY = 30 * 60000; // so lange muss die App im Hintergrund gewesen sein, um neu zu begrüßen
const box = $('#hello');
const card = $('.hello-card', box);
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
/** Muss direkt aus einem Fingertipp kommen, sonst bleibt der Ton gesperrt. */
async function unlock() {
  if (!prefs.sound || !ctx) return;
  await ctx.resume().catch(() => {});
  await ready;
}
let story = null;
function close() {
  story?.stop();
  if (box.classList.contains('bye')) return;
  box.classList.add('bye');
  setTimeout(() => { box.hidden = true; reset(card); }, 350);
}
swipe(card, { down: () => { slideOut(card); close(); }, edge: true });
box.addEventListener('click', async (e) => {
  const cat = e.target.closest('.hello-cat');
  const saying = box.classList.contains('say');
  const looking = e.target.closest('.story') && !e.target.closest('[data-act], a'); // im Rückblick blättern
  if (saying && !cat && !looking) close();
  if (heard && !cat) return;
  await unlock();
  if (saying) meowOnce(); else tapped();
});

/** @param {(final: boolean) => ({ html: string, news: boolean, story: object } | null)} content  liefert den Inhalt, sobald die Daten da sind */
async function perform(content) {
  const name = store.get(NAME);
  const text = name ? `Willkommen, ${name}!` : 'Willkommen!';
  $('.hello-text b', box).textContent = name || '';
  heard = false;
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
  box.classList.add('say'); // Einstein wird klein, dann erscheinen „Willkommen“ und der Name
  if (audible()) { playChime(); speak(text); }

  await wait(1300);

  let news = null;
  for (let i = 0; i < 40 && !news; i += 1) { // höchstens 6 Sekunden auf frische Daten warten
    if (!$('#gate').hidden) { await wait(900); close(); return; } // nicht angemeldet: weiter zur Anmeldung
    news = content(i === 39);
    if (!news) await wait(150);
  }
  if (!news) { close(); return; }
  $('.hello-news', box).innerHTML = news.html;
  box.classList.add('card');
  await wait(350);
  if (box.classList.contains('bye')) return;
  story = playStory($('.hello-news', box), news.story);
  if (await story.done && !news.news) close(); // Nichts Neues und nichts angetippt: von selbst weiter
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
