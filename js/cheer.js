/* Alle Schulden sind beglichen: Einstein springt kurz hoch und jubelt mit beiden Pfoten. */
import { prefs } from './state.js';

const SRC = 'media/einstein-jubelt.webp';
const POSES = [2, 1, 0, 1]; // Pfote runter, rauf, runter …
const POSE = 95;
const SHOW = 2600;

export async function cheer() {
  if (!prefs.einstein) return;
  const img = new window.Image(); img.src = SRC;
  await img.decode();
  const el = document.createElement('div');
  el.className = 'cheer';
  el.innerHTML = '<p role="status"><b>Quitt!</b>Niemand schuldet mehr etwas.</p><i aria-hidden="true"></i>';
  document.body.append(el);
  const cat = el.querySelector('i');
  let n = 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const timer = calm ? 0 : setInterval(() => { n += 1; cat.style.setProperty('--pose', POSES[n % POSES.length]); }, POSE);
  const end = () => { window.clearInterval(timer); clearTimeout(over); el.classList.add('off'); setTimeout(() => el.remove(), 300); };
  const over = setTimeout(end, SHOW);
  el.addEventListener('click', end, { once: true });
}
