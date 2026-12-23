/* Einstein klatscht ab: Er sitzt unten neben seiner Sprechblase. Hält man den Knopf, hebt er aus
   genau dieser Haltung die Pfote, holt aus und schlägt auf den Finger. Die Bilder sind eine
   durchgehende Aufnahme des echten Katers, ohne Farbfilter; nur die Kette ist dazugezeichnet. */
const SHEET = { src: 'media/einstein-klatscht.webp', width: 640, height: 989, columns: 4 };
const HIT = { x: 0.1, y: 0.394 }; // hier ist die Pfote im letzten Bild, gemessen an Breite und Höhe
const EYES = { x: 0.642, y: 0.262, apart: 0.187 }; // Mitte zwischen den Augen im ersten Bild, Augenabstand
const HEAD = { left: 0.31, right: 0.82 }; // Kopf im ersten Bild
const PAW = 0.97; // rechter Rand der erhobenen Pfote
const PHOTO = { y: 0.4, apart: 0.246 }; // Augen im Begrüßungsfoto (tools/draw-einstein.js)
const SIT = 0.72; // sitzend etwas kleiner, beim Schlag kommt er näher
const DEEP = 0.5; // so viel seiner Höhe reicht unter den Finger, bevor das Bild unten endet
const RAISE = [1, 2, 3, 4, 5, 6]; // Pfote hoch …
const STRIKE = [7, 8, 9, 10, 11, 12, 13]; // … und zack
const HOLD = 900; // so lange muss man halten
const FRAME = 34;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

let sheet = null;
/** Bilder vorab laden, damit beim Halten nichts ruckelt. */
export function loadClap() {
  sheet ??= (async () => { const img = new window.Image(); img.src = SHEET.src; await img.decode(); return img; })();
  sheet.catch(() => { sheet = null; });
  return sheet;
}

/**
 * @param {HTMLElement} box  die Begrüßung
 * @param {HTMLElement} button  der Knopf zum Halten
 * @param {{ hold: () => void, hit: () => void, done: () => void }} o  hold: Finger liegt auf, hit: Pfote trifft, done: danach
 */
export function holdToClap(box, button, { hold, hit, done }) {
  const cat = document.createElement('canvas');
  cat.className = 'clap-cat'; cat.width = SHEET.width; cat.height = SHEET.height; cat.setAttribute('aria-hidden', 'true');
  const burst = document.createElement('i');
  burst.className = 'clap-burst';
  box.append(burst, cat);
  const c = cat.getContext('2d');
  let img = null;
  let run = 0; // zählt hoch: Wer loslässt, macht den laufenden Durchgang ungültig
  let pointer = null;
  let striking = false;
  let short = 0;
  let move = null;
  let sitting = '';
  let finger = [0, 0]; // Abstand vom Knopfmittelpunkt
  let frame = 0;

  const show = (i) => {
    frame = i;
    if (!img) return;
    c.clearRect(0, 0, cat.width, cat.height);
    c.drawImage(img, (i % SHEET.columns) * SHEET.width, Math.floor(i / SHEET.columns) * SHEET.height, SHEET.width, SHEET.height, 0, 0, SHEET.width, SHEET.height);
  };
  /** Verschiebung gegenüber dem Knopf in Punkten, dann drehen und verkleinern. Drehpunkt ist die Pfote im letzten Bild. */
  const at = (x, y, turn, size) => `translate(${x}px, ${y}px) translate(${-HIT.x * 100}%, ${-HIT.y * 100}%) rotate(${turn}deg) scale(${size})`;
  const middle = () => { // ohne Verkleinern oder Hereingleiten des Knopfs
    const card = button.offsetParent;
    return [box.clientWidth / 2, card.offsetTop + button.offsetTop + button.offsetHeight / 2];
  };
  /** Größe und Sitzplatz ausrechnen; danach richten sich auch das Begrüßungsfoto und die Sprechblase. */
  function layout() {
    const [x, y] = middle();
    const { clientWidth, clientHeight } = box;
    const height = Math.min(1270, Math.max(464, (clientHeight - y) / DEEP));
    const width = height * (SHEET.width / SHEET.height);
    [cat, burst].forEach((el) => { el.style.left = `${x}px`; el.style.top = `${y}px`; });
    cat.style.width = `${width}px`;
    const left = Math.max(12, clientWidth / 2 - 270); // hier beginnt sein Kopf
    const dx = left - x - (HEAD.left - HIT.x) * SIT * width;
    const eyes = [x + dx + (EYES.x - HIT.x) * SIT * width, clientHeight - 0.31 * SIT * height];
    sitting = at(dx, eyes[1] - y - (EYES.y - HIT.y) * SIT * height, 0, SIT);
    const photo = box.querySelector('.hello-cat');
    const big = (PHOTO.apart * photo.offsetWidth) / (EYES.apart * width); // so groß wäre er mit den Augen des Fotos
    const start = at(clientWidth / 2 - x - (EYES.x - HIT.x) * big * width, photo.offsetTop + PHOTO.y * photo.offsetHeight - y - (EYES.y - HIT.y) * big * height, 0, big);
    const set = (name, value) => box.style.setProperty(name, value);
    set('--sit-size', (EYES.apart * SIT * width) / (PHOTO.apart * photo.offsetWidth));
    set('--sit-x', `${eyes[0] - clientWidth / 2}px`);
    set('--sit-y', `${eyes[1] - photo.offsetTop - PHOTO.y * photo.offsetHeight}px`);
    set('--say-x', `${x + dx + (HEAD.right - HIT.x) * SIT * width + 16}px`);
    set('--say-y', `${clientHeight - eyes[1] - 34}px`);
    return { start, ready: at(Math.min(-0.33 * width, clientWidth / 2 - 8 - (PAW - HIT.x) * width), 0.17 * height, 4, 1) };
  }
  const go = (to, duration, easing) => {
    const from = getComputedStyle(cat).transform;
    move?.cancel();
    move = cat.animate([{ transform: from }, { transform: to }], { duration, easing, fill: 'forwards' });
  };
  /** Vom Begrüßungsfoto übernehmen, während es nach unten gleitet: Beide bewegen sich mit den Augen genau aufeinander. */
  async function sit() {
    layout();
    const began = performance.now();
    img = await loadClap().catch(() => null);
    if (!img || !box.classList.contains('say') || button.matches('.held, .hit')) return;
    const { start: from } = layout();
    show(0);
    cat.style.transform = sitting;
    if (!calm() && performance.now() - began < 60) move = cat.animate([{ transform: from }, { transform: sitting }], { duration: 550, easing: 'cubic-bezier(.3, 1.2, .4, 1)' }); // wie .hello-cat
    box.classList.add('seated');
  }

  async function begin(dx, dy) {
    run += 1; const mine = run;
    const ours = () => run === mine;
    finger = [dx, dy];
    button.classList.add('held');
    hold();
    if (!img || calm()) { await wait(HOLD); if (ours()) { striking = true; hit(); done(); } return; }
    const { ready } = layout();
    box.classList.add('clapping');
    go(ready, HOLD * 0.5, 'cubic-bezier(.3, .1, .2, 1)');
    for (const i of RAISE) { await wait(HOLD * (i < 4 ? 0.07 : 0.11)); if (!ours()) return; show(i); }
    await wait(HOLD * 0.18); if (!ours()) return;
    show(5); await wait(HOLD * 0.12); if (!ours()) return; // zielt noch einmal kurz
    show(6); await wait(HOLD * 0.16); if (!ours()) return;
    striking = true; // ab hier kommt der Schlag, auch wenn der Finger schon weg ist
    box.classList.add('strike');
    burst.style.translate = `${finger[0]}px ${finger[1]}px`;
    go(at(...finger, -5, 1), FRAME * STRIKE.length, 'cubic-bezier(.6, 0, .9, .6)');
    for (const i of STRIKE) { show(i); await wait(FRAME); }
    button.classList.replace('held', 'hit'); burst.classList.add('on');
    navigator.vibrate?.(25);
    hit();
    await wait(420);
    done();
  }
  /** Losgelassen, bevor er zuschlägt: Er nimmt die Pfote herunter und setzt sich wieder. */
  async function stop() {
    if (striking || !button.classList.contains('held')) return;
    run += 1; const mine = run;
    button.classList.remove('held', 'nudge'); void button.offsetWidth; button.classList.add('nudge');
    box.classList.remove('clapping');
    if (!img || calm()) return;
    go(sitting, 320, 'ease-out');
    while (frame > 0) { show(frame - 1); await wait(40); if (run !== mine) return; }
  }

  const spot = (e) => { const r = button.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
  button.addEventListener('pointerdown', (e) => {
    if (striking || pointer !== null || e.button) return;
    pointer = e.pointerId; button.setPointerCapture?.(pointer);
    begin(...spot(e));
  });
  button.addEventListener('pointermove', (e) => { if (e.pointerId === pointer && !striking) finger = spot(e); });
  const release = (e) => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    if (striking) return;
    stop();
    // Wer mehrmals nur tippt (oder das Halten nicht schafft), kommt trotzdem hinein
    short += 1;
    if (e.type === 'pointerup' && short >= 2) begin(0, 0);
  };
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('contextmenu', (e) => e.preventDefault());
  // Tastatur und Vorlesefunktion lösen nur einen Klick aus
  button.addEventListener('click', (e) => { if (!striking && e.detail === 0 && !button.classList.contains('held')) begin(0, 0); });
  window.addEventListener('resize', () => {
    if (box.hidden || !box.classList.contains('say') || button.matches('.held, .hit')) return;
    layout(); move?.cancel(); move = null; cat.style.transform = sitting;
  });

  const reset = () => { // für die nächste Begrüßung zurücksetzen
    run += 1; pointer = null; striking = false; short = 0;
    move?.cancel(); move = null;
    button.classList.remove('held', 'hit', 'nudge'); box.classList.remove('seated', 'clapping', 'strike'); burst.classList.remove('on');
  };
  return { sit, reset };
}
