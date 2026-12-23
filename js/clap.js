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
const RAISE = [[0.07, 1], [0.14, 2], [0.21, 3], [0.32, 4], [0.43, 5], [0.54, 6], [0.72, 5], [0.84, 6]]; // wann welches Bild: Pfote hoch, kurz zielen …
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
 * @param {{ hold: () => void, early: () => void, hit: () => void, done: () => void }} o  hold: Finger liegt auf, early: zu früh losgelassen, hit: Pfote trifft, done: danach
 */
export function holdToClap(box, button, { hold, early, hit, done }) {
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
  let move = null;
  let sitting = '';
  let finger = [0, 0]; // Abstand vom Knopfmittelpunkt
  let frame = 0;
  let began = 0;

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
    const set = (name, value) => box.style.setProperty(name, value);
    set('--sit-size', (EYES.apart * SIT * width) / (PHOTO.apart * photo.offsetWidth));
    set('--sit-x', `${eyes[0] - clientWidth / 2}px`);
    set('--sit-y', `${eyes[1] - photo.offsetTop - PHOTO.y * photo.offsetHeight}px`);
    set('--say-x', `${x + dx + (HEAD.right - HIT.x) * SIT * width + 26}px`);
    set('--say-y', `${clientHeight - eyes[1] - 34}px`);
    return { ready: at(Math.min(-0.33 * width, clientWidth / 2 - 8 - (PAW - HIT.x) * width), 0.17 * height, 4, 1) };
  }
  const go = (to, duration, easing) => {
    const from = getComputedStyle(cat).transform;
    move?.cancel();
    move = cat.animate([{ transform: from }, { transform: to }], { duration, easing, fill: 'forwards' });
  };
  /** Platz für den sitzenden, redenden Einstein ausrechnen. Der aus dem Video übernimmt erst, wenn der Finger aufliegt. */
  async function sit() {
    layout();
    img = await loadClap().catch(() => null);
  }
  /** Genau an der Stelle des redenden Einsteins erscheinen, Augen auf Augen. */
  function takeOver() {
    if (box.classList.contains('moving')) return;
    show(0);
    move?.cancel(); move = null;
    cat.style.transform = sitting;
    box.classList.add('moving');
  }

  async function begin(dx, dy) {
    run += 1; const mine = run;
    const ours = () => run === mine;
    finger = [dx, dy]; began = performance.now();
    button.classList.add('held');
    hold();
    if (!img || calm()) { await wait(HOLD); if (ours()) { striking = true; hit(); swallowClick(); done(); } return; }
    const { ready } = layout();
    takeOver();
    box.classList.add('clapping');
    go(ready, HOLD * 0.5, 'cubic-bezier(.3, .1, .2, 1)');
    // Nach der Uhr statt nach gezählten Pausen: Der Schlag kommt genau, wenn der Ring voll ist, auch auf langsamen Geräten
    for (const [time, i] of RAISE) {
      await wait(began + HOLD * time - performance.now()); if (!ours()) return;
      show(time < 0.6 ? Math.max(i, frame) : i);
    }
    await wait(began + HOLD - performance.now()); if (!ours()) return;
    striking = true; // ab hier kommt der Schlag, auch wenn der Finger schon weg ist
    box.classList.add('strike');
    burst.style.translate = `${finger[0]}px ${finger[1]}px`;
    go(at(...finger, -5, 1), FRAME * STRIKE.length, 'cubic-bezier(.6, 0, .9, .6)');
    for (const i of STRIKE) { show(i); await wait(FRAME); }
    button.classList.replace('held', 'hit'); burst.classList.add('on');
    navigator.vibrate?.(25);
    hit();
    await wait(420);
    swallowClick();
    done();
  }
  /** Losgelassen, bevor er zuschlägt: Er nimmt die Pfote herunter und setzt sich wieder. */
  async function stop() {
    if (striking || !button.classList.contains('held') || performance.now() - began >= HOLD) return;
    run += 1; const mine = run;
    button.classList.remove('held', 'nudge'); void button.offsetWidth; button.classList.add('nudge');
    if (!img || calm()) { box.classList.remove('clapping'); early(); return; }
    while (frame < 3) { show(frame + 1); await wait(45); if (run !== mine) return; } // auch beim schnellen Antippen zuckt die Pfote hoch
    go(sitting, 280, 'ease-out');
    const down = 280 / frame;
    while (frame > 0) { show(frame - 1); await wait(down); if (run !== mine) return; }
    box.classList.remove('moving', 'clapping'); // er sitzt wieder und redet
    early();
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
    stop();
  };
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('contextmenu', (e) => e.preventDefault());
  // Tastatur und Vorlesefunktion lösen nur einen Klick aus
  button.addEventListener('click', (e) => { if (!striking && e.detail === 0 && !button.classList.contains('held')) begin(0, 0); });
  window.addEventListener('resize', () => {
    if (box.hidden || !box.classList.contains('say') || button.matches('.held, .hit')) return;
    layout();
  });

  /** Liegt der Finger beim Öffnen noch auf, drückt das Loslassen sonst auf das, was dahinter zum Vorschein kommt. */
  function swallowClick() {
    if (pointer === null) return;
    const block = (e) => { e.preventDefault(); e.stopPropagation(); };
    const free = () => window.removeEventListener('click', block, true);
    window.addEventListener('click', block, true);
    ['pointerup', 'pointercancel'].forEach((name) => window.addEventListener(name, () => setTimeout(free, 350), { capture: true, once: true }));
    window.addEventListener('pointerdown', free, { capture: true, once: true }); // der nächste Tipp zählt wieder
    setTimeout(free, 6000);
  }

  const reset = () => { // für die nächste Begrüßung zurücksetzen
    run += 1; pointer = null; striking = false;
    move?.cancel(); move = null;
    button.classList.remove('held', 'hit', 'nudge'); box.classList.remove('moving', 'clapping', 'strike'); burst.classList.remove('on');
  };
  return { sit, reset };
}
