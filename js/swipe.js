/* Wischgesten wie auf dem iPhone: nach unten schließt, nach rechts geht zurück, von oben ziehen holt Einstein.
   Das Fenster folgt dem Finger und federt zurück, wenn man zu kurz wischt. */
const START = 4; // ab so vielen Punkten steht die Richtung fest
const EDGE = 22; // hier beginnt die eigene Zurück-Geste von iOS
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Ist alles über dem Finger ganz nach oben gescrollt? Sonst soll Wischen nach unten scrollen. */
const atTop = (el, root) => { for (let n = el; n; n = n.parentElement) { if (n.scrollTop > 0) return false; if (n === root) break; } return true; };
/** Liegt der Finger auf etwas, das man seitlich scrollt? */
const scrollsSideways = (el, root) => {
  for (let n = el; n && n !== root; n = n.parentElement) if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
  return false;
};
function place(el, dir, distance) {
  el.style.translate = dir === 'right' ? `${distance}px 0` : `0 ${dir === 'up' ? -distance : distance}px`;
  el.style.setProperty('--drag', Math.min(1, distance / (dir === 'right' ? innerWidth : innerHeight))); // Hintergrund wird heller
}
/** Stellt das Element wieder an seinen Platz, sofort. */
export function reset(el) { el.style.transition = ''; el.style.translate = ''; el.style.removeProperty('--drag'); }
/** Schiebt das Element aus dem Bild; danach muss es geschlossen und mit reset() zurückgestellt werden. */
export function slideOut(el, dir = 'down') {
  if (calm()) return Promise.resolve();
  el.style.transition = 'translate .22s ease-out';
  place(el, dir, dir === 'right' ? innerWidth : innerHeight);
  return new Promise((r) => { setTimeout(r, 220); });
}
/** Nach dem Zurückwischen: Die vorige Ansicht kommt von links herein. */
export function slideBack(el) { if (!calm()) el.animate([{ transform: 'translateX(-25%)', opacity: 0.4 }, {}], { duration: 260, easing: 'ease-out' }); }
export function settle(el) {
  el.style.transition = 'translate .3s cubic-bezier(.2, .9, .3, 1)';
  place(el, 'down', 0);
  setTimeout(() => { if (el.style.translate.startsWith('0')) reset(el); }, 300);
}

/**
 * @param {HTMLElement} root  hier wird gewischt
 * @param {{ down?: () => void, right?: () => void, up?: () => void, moving?: (dir: string) => HTMLElement,
 *           ready?: (dir: string, target: HTMLElement) => boolean, edge?: boolean, reach?: number }} o
 *   down/right/up: läuft, wenn weit oder schnell genug gewischt wurde, und kümmert sich um slideOut() oder settle().
 *   edge: auch am linken Rand selbst zuständig sein (in Fenstern, sonst blättert iOS die Seite dahinter um)
 *   reach: beim Herunterziehen muss der Finger so weit; Schwung allein reicht nicht. Ab da trägt das Element die Klasse „far“.
 */
export function swipe(root, { down, right, up, moving = () => root, ready = () => true, edge = false, reach = 0 }) {
  let s = null;
  const pull = (o) => (o.dir === 'down' ? reach : 0);
  root.addEventListener('touchstart', (e) => {
    s = null;
    const { target } = e; const [touch] = e.touches;
    if (e.touches.length > 1) return;
    if (target === document.activeElement && target.matches('input, textarea')) return; // Text markieren
    const inEdge = touch.clientX < EDGE;
    if (inEdge && !edge) return;
    const can = { down: down && ready('down', target) && atTop(target, root), right: right && ready('right', target) && !scrollsSideways(target, root), up: up && ready('up', target) };
    if (!can.down && !can.right && !can.up) return;
    s = { target, inEdge, x: touch.clientX, y: touch.clientY, dir: '', distance: 0, speed: 0, at: e.timeStamp, can };
    if (inEdge) e.preventDefault();
  }, { passive: !edge });
  root.addEventListener('touchmove', (e) => {
    if (!s) return;
    const dx = e.touches[0].clientX - s.x; const dy = e.touches[0].clientY - s.y;
    if (!s.dir) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < START) return;
      if (s.can.down && dy > Math.abs(dx)) s.dir = 'down';
      else if (s.can.up && -dy > Math.abs(dx)) s.dir = 'up';
      else if (s.can.right && dx > Math.abs(dy) * 1.5) s.dir = 'right';
      if (!s.dir || e.touches.length > 1 || !e.cancelable) { s = null; return; }
      moving(s.dir).style.transition = 'none';
    }
    e.preventDefault();
    const distance = Math.max(0, s.dir === 'down' ? dy : s.dir === 'up' ? -dy : dx);
    s.speed = (distance - s.distance) / Math.max(1, e.timeStamp - s.at);
    s.distance = distance; s.at = e.timeStamp;
    const far = pull(s);
    if (far) moving(s.dir).classList.toggle('far', distance >= far);
    place(moving(s.dir), s.dir, far ? Math.min(distance, far) + Math.max(0, distance - far) * 0.2 : distance);
  }, { passive: false });
  const end = (e) => {
    const done = s; s = null;
    if (!done) return;
    if (!done.dir) { if (done.inEdge && e.type === 'touchend') { done.target.focus?.(); done.target.click(); } return; } // nur getippt
    const el = moving(done.dir);
    const size = done.dir === 'right' ? el.offsetWidth : el.offsetHeight;
    const still = e.timeStamp - done.at > 120; // Finger blieb stehen: kein Schwung
    const far = pull(done);
    const need = far || (done.dir === 'up' ? 36 : 0); // nach oben ist am oberen Rand wenig Platz
    const enough = e.type === 'touchend' && (need ? done.distance >= need : done.distance > size * 0.33 || (!still && done.speed > 0.45 && done.distance > 30));
    if (!enough) settle(el); else ({ down, right, up })[done.dir]();
  };
  root.addEventListener('touchend', end);
  root.addEventListener('touchcancel', end);
}
