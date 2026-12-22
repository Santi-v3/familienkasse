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
  const bubble = $('p', el);
  const text = next(facts);
  $('[role=status]', el).textContent = text; // für VoiceOver: einmal ganz, nicht Buchstabe für Buchstabe
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { bubble.textContent = text; return; }

  bubble.style.minHeight = `${bubble.offsetHeight}px`; // Blase wird nie kleiner, damit darunter nichts springt
  const said = document.createElement('span');
  const rest = document.createElement('span'); // unsichtbar, hält den Platz für den ganzen Satz frei
  rest.className = 'unsaid';
  bubble.replaceChildren(said, rest);
  const mouth = (open) => el.classList.toggle('open', open);
  let at = 0; let timer = 0; let since = 0;

  const end = () => { clearTimeout(timer); mouth(false); bubble.textContent = text; finish = null; };
  finish = (other) => { end(); return other === el; };
  const step = () => {
    if (!el.isConnected) { end(); return; } // Ansicht wurde neu gezeichnet
    at += 1;
    said.textContent = text.slice(0, at); rest.textContent = text.slice(at);
    if (at >= text.length) { end(); return; }
    const pause = /[.!?:,]/.test(text[at - 1]) && text[at] === ' ';
    since += LETTER;
    if (pause) { mouth(false); since = MOUTH; } else if (since >= MOUTH) { mouth(!el.classList.contains('open')); since = 0; }
    timer = setTimeout(step, pause ? 260 : LETTER);
  };
  mouth(true);
  step();
}
