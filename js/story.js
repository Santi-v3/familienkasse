/* Rückblick in der Begrüßung: Was ist neu, seit man weg war? Bei mehreren neuen Ausgaben auch: von wem und wofür. */
import { $, $$, esc, eurRound } from './util.js';
import { ringHtml, spinRing, stopRing } from './ring.js';

const TABS = { news: 'Neu', who: 'Wer', what: 'Wofür' };
const topics = (data) => Object.keys(TABS).filter((k) => data[k]?.length);

/** @param {{ news: string, who: object[], what: object[] }} data  news ist fertiges HTML; Teile mit Name, Farbe und Zeichen (badge) */
export function storyHtml(data) {
  const tabs = topics(data);
  if (!tabs.length) return '';
  return `<div class="story ${tabs.length > 1 ? 'tabs' : ''}">${tabs.length > 1 ? `<div class="seg">${tabs.map((k) => `<button type="button" data-story="${k}">${TABS[k]}</button>`).join('')}</div>` : ''}<div class="story-stage"></div></div>`;
}
function ring(parts, label) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return `<div class="ring">${ringHtml(parts, label, `<b data-count="${total}">${eurRound(total)}</b><span>neu</span>`)}
    <ul class="ring-legend">${parts.map((p, i) => `<li style="--i:${i}">${p.badge}<span>${esc(p.name)}</span><b data-count="${p.value}">${eurRound(p.value)}</b></li>`).join('')}</ul></div>`;
}
/**
 * Spielt den Rückblick ab: ein Thema nach dem anderen. Wer selbst tippt, übernimmt.
 * @returns {{ stop: () => void }}
 */
export function playStory(root, data) {
  const stage = $('.story-stage', root);
  if (!stage) return { stop() {} };
  const keys = topics(data);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let timer = 0; let before = null;
  function show(key) {
    stopRing();
    $$('.seg button', root).forEach((b) => { const on = b.dataset.story === key; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    stage.classList.toggle('play', !calm);
    if (key === 'news') { stage.innerHTML = `<div class="list story-news">${data.news}</div>`; before = null; return; }
    stage.innerHTML = ring(data[key], TABS[key]);
    spinRing(stage, data[key], { before, format: eurRound });
    before = data[key];
  }
  const stop = () => { clearTimeout(timer); stopRing(); };
  function next(i) {
    show(keys[i]);
    if (i + 1 < keys.length && !calm) timer = setTimeout(() => next(i + 1), i ? 3600 : 4500);
  }
  root.onclick = (e) => { const tab = e.target.closest('[data-story]'); if (tab) { stop(); show(tab.dataset.story); } };
  next(0);
  return { stop };
}
