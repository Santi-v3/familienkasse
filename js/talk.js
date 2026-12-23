/* Einstein antippen: Er sagt etwas Neues. Der Text tippt sich ein, dabei geht sein Maul auf und zu. */
import { $ } from './util.js';
import { talker } from './einstein.js';

const LETTER = 34; // Millisekunden pro Zeichen
const MOUTH = 120; // so lange bleibt das Maul mindestens offen oder zu
const next = talker();
let finish = null; // beendet den laufenden Satz sofort

/**
 * @param {HTMLElement} el     die Sprechblase mit Bild (.einstein)
 * @param {string[]} facts     was er gerade Wahres erzählen kann
 */
export function talk(el, facts) {
  if (finish?.(el)) return; // Tipp während er spricht: den Satz gleich ganz zeigen
  const text = next(facts);
  $('[role=status]', el).textContent = text; // für VoiceOver: einmal ganz, nicht Buchstabe für Buchstabe
  const bubble = $('p', el);
  bubble.style.minHeight = `${bubble.offsetHeight}px`; // Blase wird nie kleiner, damit darunter nichts springt
  speak(el, bubble, text);
}
/** Beendet, was er gerade sagt; der Text steht dann ganz da. */
export const hush = () => finish?.();

/**
 * Tippt den Text ein und bewegt dabei das Maul.
 * @param {HTMLElement} el      bekommt die Klasse „open“, solange das Maul offen ist
 * @param {HTMLElement} bubble  hier steht der Text
 * @param {number} atOnce       Zeichen auf einmal; mehr für lange Antworten
 */
export function speak(el, bubble, text, atOnce = 1) {
  hush();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { bubble.textContent = text; return; }
  const said = document.createElement('span');
  const rest = document.createElement('span'); // unsichtbar, hält den Platz für den ganzen Satz frei
  rest.className = 'unsaid';
  bubble.replaceChildren(said, rest);
  const mouth = (open) => el.classList.toggle('open', open);
  let at = 0; let timer = 0; let since = 0;

  const end = () => { clearTimeout(timer); mouth(false); bubble.textContent = text; finish = null; };
  finish = (other) => { end(); return other === el; };
  const step = () => {
    if (!bubble.isConnected) { end(); return; } // Ansicht wurde neu gezeichnet
    at += atOnce;
    said.textContent = text.slice(0, at); rest.textContent = text.slice(at);
    if (at >= text.length) { end(); return; }
    const pause = atOnce === 1 && /[.!?:,]/.test(text[at - 1]) && text[at] === ' ';
    since += LETTER;
    if (pause) { mouth(false); since = MOUTH; } else if (since >= MOUTH) { mouth(!el.classList.contains('open')); since = 0; }
    timer = setTimeout(step, pause ? 260 : LETTER);
  };
  mouth(true);
  step();
}
