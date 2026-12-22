/* Animierter Rückblick in der Begrüßung: Wer hat wie viel bezahlt, wofür, und wie lief es zuletzt?
   Oben die reinen Rechenschritte (getestet), darunter das Zeichnen. */
import { $, $$, esc, eurRound } from './util.js';
import { addMonths, monthOf } from './series.js';

/**
 * Größte Teile zuerst; was nicht mehr passt, kommt zu `rest`.
 * @returns {{ id: string, value: number }[]}
 */
export function slices(list, key, max = 5, rest = '') {
  const map = new Map();
  for (const e of list) map.set(key(e), (map.get(key(e)) || 0) + e.amount);
  const other = map.get(rest) || 0;
  map.delete(rest);
  const sorted = [...map].map(([id, value]) => ({ id, value })).sort((a, b) => b.value - a.value);
  const fits = sorted.length + (other ? 1 : 0) <= max;
  const top = fits ? sorted : sorted.slice(0, max - 1);
  const left = other + sorted.slice(top.length).reduce((s, x) => s + x.value, 0);
  return left ? [...top, { id: rest, value: left }] : top;
}
/** Anfang und Ende jedes Teils auf einem Kreis von 0 bis 100. */
export function arcs(parts) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  let at = 0;
  return parts.map((p) => { const from = at; at += (p.value / total) * 100; return { ...p, from, to: at }; });
}
/** Die letzten `n` Monate mit den Anteilen je Person. */
export function course(list, until, n = 6) {
  return Array.from({ length: n }, (_, i) => {
    const month = addMonths(until, i - n + 1);
    const parts = slices(list.filter((e) => monthOf(e.date) === month), (e) => e.paidBy);
    return { month, total: parts.reduce((s, p) => s + p.value, 0), parts };
  });
}

/* ---------- Aufbau ---------- */
/* Teile kommen von views.js schon mit Name, Farbe und fertigem Zeichen (Bild oder Symbol):
   { news: html, title, who: Part[], what: Part[], months: { label, total, parts: Part[] }[] } */
const legend = (parts, total) => `<ul class="ring-legend">${parts.map((p, i) => `<li style="--i:${i}">${p.badge}<span>${esc(p.name)}</span><b data-count="${p.value}">${eurRound(p.value)}</b><small>${Math.round((p.value / total) * 100)} %</small></li>`).join('')}</ul>`;
const ring = (parts, title, label) => {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return `<div class="ring"><div class="ring-chart"><svg viewBox="0 0 120 120" role="img" aria-label="${esc(label)}: ${esc(parts.map((p) => `${p.name} ${eurRound(p.value)}`).join(', '))}"><g></g><g></g></svg>
    <p><b data-count="${total}">${eurRound(total)}</b>${esc(title)}</p></div>${legend(parts, total)}</div>`;
};
const columns = ({ months, who }) => {
  const top = Math.max(1, ...months.map((m) => m.total));
  const people = [...new Map([...who, ...months.flatMap((m) => m.parts)].map((p) => [p.id, p])).values()];
  const inOrder = (parts) => people.flatMap((p) => parts.filter((x) => x.id === p.id)); // gleiche Reihenfolge in jeder Säule
  return `<div class="tower"><div class="tower-cols">${months.map((m, i) => `<div style="--i:${i}"><b>${m.total ? eurRound(m.total) : ''}</b>
      <i style="height:${(m.total / top) * 100}%">${inOrder(m.parts).map((p) => `<u style="flex:${p.value};background:${esc(p.color)}"></u>`).join('')}</i><span>${esc(m.label)}</span></div>`).join('')}</div>
    <p class="tower-legend">${people.map((p) => `<span><i style="background:${esc(p.color)}"></i>${esc(p.name)}</span>`).join('')}</p></div>`;
};
const TABS = { news: 'Neu', who: 'Wer', what: 'Wofür', months: 'Verlauf' };
const has = (data, key) => (key === 'months' ? data.months?.filter((m) => m.total).length > 1 : data[key]?.length > 0);

export function storyHtml(data) {
  const tabs = Object.keys(TABS).filter((k) => has(data, k));
  return tabs.length ? `<div class="story">${tabs.length > 1 ? `<div class="seg">${tabs.map((k) => `<button type="button" data-story="${k}">${TABS[k]}</button>`).join('')}</div>` : ''}<div class="story-stage" data-first="${tabs[0]}"></div></div>` : '';
}

/* ---------- Bewegung ---------- */
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t) => 1 - (1 - t) ** 3;
const GAP = 0.7; // Lücke zwischen den Teilen, in Prozent des Kreises
const circles = (parts) => arcs(parts).map((p) => ({ ...p, el: `<circle cx="60" cy="60" r="49" pathLength="100" stroke="${esc(p.color)}"/>` }));
/** Zeigt den Ring nur bis `sweep` (0 bis 100). */
function sweepRing(group, parts, sweep) {
  const gap = parts.length > 1 ? GAP : 0;
  [...group.children].forEach((el, i) => {
    const length = Math.max(0, Math.min(parts[i].to - gap, sweep) - parts[i].from);
    el.style.strokeDasharray = `${length} 100`;
    el.style.strokeDashoffset = -parts[i].from;
    el.style.opacity = length ? 1 : 0;
  });
}

/**
 * Spielt den Rückblick ab: ein Thema nach dem anderen. Wer selbst tippt, übernimmt.
 * @returns {{ done: Promise<boolean>, stop: () => void }} done: true, wenn alles von selbst durchgelaufen ist
 */
export function playStory(root, data) {
  const stage = $('.story-stage', root);
  if (!stage) return { done: Promise.resolve(true), stop() {} };
  const keys = Object.keys(TABS).filter((k) => has(data, k));
  let frame = 0; let timer = 0; let previous = null; let finish;
  const done = new Promise((r) => { finish = r; });

  function show(key) {
    cancelAnimationFrame(frame);
    $$('.seg button', root).forEach((b) => { const on = b.dataset.story === key; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    const parts = key === 'who' || key === 'what' ? data[key] : null;
    stage.innerHTML = key === 'news' ? `<div class="list story-news">${data.news}</div>` : parts ? ring(parts, data.title, TABS[key]) : columns(data);
    stage.classList.toggle('play', !calm());
    if (!parts) { previous = null; return; }
    const [old, fresh] = $$('svg g', stage);
    const next = circles(parts);
    fresh.innerHTML = next.map((p) => p.el).join('');
    if (calm()) { sweepRing(fresh, next, 100); return; }
    // Der neue Ring dreht sich über den alten
    if (previous) { old.innerHTML = previous.map((p) => p.el).join(''); }
    const before = previous; previous = next;
    const counters = $$('[data-count]', stage).map((el) => [el, Number(el.dataset.count)]);
    let began = 0;
    const step = (now) => {
      began ||= now;
      const t = Math.min(1, (now - began) / 1100);
      const sweep = ease(t) * 100;
      sweepRing(fresh, next, sweep);
      if (before) { sweepRing(old, before, 100); old.style.opacity = 1 - ease(t); }
      for (const [el, value] of counters) if (!before || el.closest('li')) el.textContent = eurRound(value * ease(t));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    step(performance.now());
  }
  const stop = () => { clearTimeout(timer); cancelAnimationFrame(frame); finish(false); };
  function next(i) {
    show(keys[i]);
    const ms = keys[i] === 'news' ? 4500 : 3600;
    timer = setTimeout(() => { if (i + 1 < keys.length) next(i + 1); else finish(true); }, ms);
  }
  root.onclick = (e) => { const tab = e.target.closest('[data-story]'); if (tab) { stop(); show(tab.dataset.story); } };
  if (calm()) show(keys[0]); else next(0);
  return { done, stop };
}
