/* Animierter Ring: Verteilung auf Personen oder Kategorien.
   Oben die reinen Rechenschritte (getestet), darunter das Zeichnen. */
import { $, $$, esc, eur } from './util.js';

/** Zählt zusammen, größte Teile zuerst. @returns {{ id: string, value: number }[]} */
export function slices(list, key, value = (e) => e.amount) {
  const map = new Map();
  for (const e of list) map.set(key(e), (map.get(key(e)) || 0) + value(e));
  return [...map].map(([id, v]) => ({ id, value: v })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
}
/** Was von einem Eintrag auf diese Personen zusammen entfällt, in Cent. */
export const shareOf = (e, people) => people.reduce((s, id) => s + (e.shares?.[id] || 0), 0);
/** Anteile je Person, größte zuerst. Zusammen genau so viel wie `shareOf` über alle Einträge. */
export const shareSlices = (list, people) => people.map((id) => ({ id, value: list.reduce((s, e) => s + (e.shares?.[id] || 0), 0) }))
  .filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
/** Höchstens `max` Teile; die kleinsten und `rest` selbst kommen hinten zu `rest` zusammen. */
export function fold(parts, max, rest) {
  const named = parts.filter((p) => p.id !== rest);
  const other = parts.find((p) => p.id === rest)?.value || 0;
  const top = named.length + (other ? 1 : 0) <= max ? named : named.slice(0, max - 1);
  const left = other + named.slice(top.length).reduce((s, p) => s + p.value, 0);
  return left ? [...top, { id: rest, value: left }] : top;
}
/** Anfang und Ende jedes Teils auf einem Kreis von 0 bis 100. */
export function arcs(parts) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  let at = 0;
  return parts.map((p) => { const from = at; at += (p.value / total) * 100; return { ...p, from, to: at }; });
}

const GAP = 0.7; // Lücke zwischen den Teilen, in Prozent des Kreises
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t) => 1 - (1 - t) ** 3;
/** Ein Teil, sichtbar nur bis `sweep` (0 bis 100). */
function dash(p, sweep, gap) {
  const full = p.to - p.from;
  const length = Math.max(0, Math.min(p.from + Math.max(full - gap, full * 0.4), sweep) - p.from);
  return { strokeDasharray: `${length} 100`, strokeDashoffset: String(-p.from), opacity: length ? '1' : '0' };
}
const circles = (parts) => parts.map((p) => {
  const d = dash(p, 100, parts.length > 1 ? GAP : 0);
  return `<circle cx="60" cy="60" r="50" pathLength="100" stroke="${esc(p.color)}" style="stroke-dasharray:${d.strokeDasharray};stroke-dashoffset:${d.strokeDashoffset}"/>`;
}).join('');

/** @param {{ id: string, name: string, color: string, value: number }[]} parts  @param {string} middle  HTML in der Mitte; Zahlen mit data-count zählen hoch */
export const ringHtml = (parts, label, middle) => `<div class="ring-chart"><svg viewBox="0 0 120 120" role="img" aria-label="${esc(label)}: ${esc(parts.map((p) => `${p.name} ${eur(p.value)}`).join(', '))}">
    <circle class="ring-base" cx="60" cy="60" r="50"/><g></g><g>${circles(arcs(parts))}</g></svg><div class="ring-middle">${middle}</div></div>`;

let frame = 0;
/**
 * Dreht den Ring in `root` auf. Mit `before` dreht sich der neue über den alten.
 * @param {(cents: number) => string} format  für die Zahlen mit data-count
 */
export function spinRing(root, parts, { before = null, format = eur } = {}) {
  cancelAnimationFrame(frame);
  if (calm() || !parts.length) return;
  const [old, fresh] = $$('svg g', root);
  const next = arcs(parts); const gap = parts.length > 1 ? GAP : 0;
  if (before?.length) old.innerHTML = circles(arcs(before));
  const sum = (list) => list.reduce((s, p) => s + p.value, 0);
  const sameTotal = before && sum(before) === sum(parts); // die Zahl in der Mitte bleibt dann stehen
  const counters = $$('[data-count]', root).filter((el) => !sameTotal || !el.closest('.ring-middle')).map((el) => [el, Number(el.dataset.count)]);
  let began = 0;
  const step = (now) => {
    began ||= now;
    const t = Math.min(1, (now - began) / 1100);
    [...fresh.children].forEach((el, i) => Object.assign(el.style, dash(next[i], ease(t) * 100, gap)));
    old.style.opacity = 1 - ease(t);
    for (const [el, value] of counters) el.textContent = format(Math.round(value * ease(t)));
    if (t < 1 && $('svg', root)?.isConnected) frame = requestAnimationFrame(step);
  };
  step(performance.now());
}
export const stopRing = () => cancelAnimationFrame(frame);
