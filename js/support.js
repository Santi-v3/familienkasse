/* Hilfe: Fehler, Wünsche und Fragen melden; Abstürze melden sich selbst. */
import { $, esc, icon } from './util.js';
import { state, prefs } from './state.js';
import { openSheet, sheetOpen, toast } from './ui.js';
import { errorText } from './data.js';
import { isOffline } from './store.js';
import { device, isInstalled } from './install.js';
import { einstein } from './views.js';
import { VERSION } from './version.js';

const KINDS = [['bug', 'Fehler'], ['idea', 'Wunsch'], ['question', 'Frage']];
const STATUS = { open: 'gemeldet', working: 'in Arbeit', done: 'erledigt', declined: 'nicht umgesetzt' };

/* ---------- Abstürze ---------- */
const recent = []; // letzte technische Fehler, werden einer Meldung beigelegt
const describe = (e) => String(e?.stack || e?.message || e).replaceAll(location.origin, '').slice(0, 1500);
const context = () => ({ version: VERSION, view: state.view, device: device(), installed: isInstalled(), online: navigator.onLine, screen: `${innerWidth}x${innerHeight}`, browser: navigator.userAgent.slice(0, 200) });
const reported = new Set();

/** Meldet einen Absturz einmal pro Sitzung, höchstens fünf insgesamt. */
export function reportCrash(e) {
  if (isOffline(e)) return; // ein Funkloch ist kein Fehler der App
  const text = describe(e);
  recent.push(text); if (recent.length > 5) recent.shift();
  if (!prefs.reports || !state.backend?.feedback || !navigator.onLine || reported.has(text) || reported.size >= 5) return;
  reported.add(text);
  state.backend.feedback.send({ kind: 'crash', message: String(e?.message || e).slice(0, 500), details: { ...context(), stack: text } }).catch(() => {});
}
addEventListener('error', (ev) => { if (ev.error) reportCrash(ev.error); });
addEventListener('unhandledrejection', (ev) => reportCrash(ev.reason));

/* ---------- Fenster ---------- */
let list = null; // null = lädt noch
export async function openSupport() {
  list = null;
  openSheet({ id: 'edit-support', title: 'Hilfe', left: 'Schließen', right: 'Senden', rightAct: 'support-send', body: formBody() });
  await loadList();
}
const formBody = () => `
  ${einstein('Klappt etwas nicht, oder fehlt dir etwas? Schreib es auf, ich gebe es weiter.')}
  <div class="section"><div class="list">
    <label class="cell field"><span>Worum geht es?</span><select id="sKind">${KINDS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>${icon('chevronDown', 'chev')}</label>
    <label class="cell field stack"><textarea id="sText" rows="5" maxlength="2000" placeholder="Was ist passiert, und was hättest du erwartet?" aria-label="Beschreibung"></textarea></label>
  </div><p class="section-foot">Version, Gerät und die letzten technischen Fehler werden mitgeschickt. Schreib keine Passwörter hinein.</p></div>
  <div class="section"><div class="section-head"><h2>Meine Meldungen</h2></div><div class="list" id="sList"></div></div>`;

async function loadList() {
  draw();
  try { list = await state.backend.feedback.list(); } catch (e) { console.error(e); list = 'error'; }
  draw();
}
function draw() {
  const el = $('#sList');
  if (!el) return;
  if (!Array.isArray(list)) { el.innerHTML = `<div class="cell"><span class="muted">${list ? 'Gerade nicht erreichbar.' : 'Lade …'}</span></div>`; return; }
  el.innerHTML = list.length ? list.map((r) => `<div class="cell"><span class="cell-main"><span class="cell-title wrap">${esc(r.message)}</span>
      ${r.answer ? `<span class="answer">${esc(r.answer)}</span>` : ''}
      <span class="cell-sub">${esc(KINDS.find(([k]) => k === r.kind)?.[1] || '')} · ${esc(new Date(r.created_at).toLocaleDateString('de-DE'))}</span></span>
      <span class="badge ${r.status === 'done' ? 'tint' : ''}">${STATUS[r.status] || STATUS.open}</span></div>`).join('')
    : '<div class="cell"><span class="muted">Noch nichts gemeldet.</span></div>';
}
export async function sendReport() {
  const message = $('#sText').value.trim();
  if (message.length < 5) { $('#sText').focus(); toast('Bitte kurz beschreiben, worum es geht.'); return; }
  const button = $('#sheetRight');
  button.disabled = true;
  try {
    await state.backend.feedback.send({ kind: $('#sKind').value, message, details: { ...context(), errors: recent } });
    if (sheetOpen('edit-support')) $('#sText').value = '';
    toast('Danke, ist gemeldet');
    await loadList();
  } catch (e) { toast(e?.code === '42P01' || e?.code === 'PGRST205' ? 'Der Support-Bereich ist noch nicht eingerichtet.' : errorText(e)); }
  button.disabled = false;
}
