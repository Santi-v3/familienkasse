/* Bausteine im iOS-Stil: Fenster von unten (Sheet), Hinweise (Alert),
   Auswahlmenü (Action Sheet), Kurzmeldung (Toast), Foto-Großansicht. */
import { $, esc, icon } from './util.js';

/* ---------- Sheet ---------- */
const sheet = $('#sheet');
let onSheetClose = null;
let liveBody = null;   // Funktion, die den Inhalt bei neuen Daten neu liefert
let lastBody = '';
let onBack = null;

/**
 * Öffnet das Fenster von unten.
 * @param {{ id: string, title: string, left?: string, onBack?: () => void, right?: string, rightAct?: string,
 *           body: string | (() => string|null), onClose?: () => void }} o
 *   left/right sind die Knöpfe in der Kopfzeile. „left“ schließt, oder ruft onBack auf.
 *   Ist body eine Funktion, zeichnet refreshSheet() den Inhalt bei neuen Daten neu;
 *   liefert sie null, gibt es den Inhalt nicht mehr und das Fenster schließt sich.
 */
export function openSheet(o) {
  onSheetClose?.();
  onSheetClose = o.onClose || null;
  liveBody = typeof o.body === 'function' ? o.body : null;
  const body = liveBody ? liveBody() : o.body;
  if (body === null) { onSheetClose = null; closeSheet(); return sheet; }
  sheet.dataset.id = o.id;
  sheet.innerHTML = `
    <div class="sheet-nav">
      <div class="nav-side">${o.left ? `<button class="nav-btn" data-close>${esc(o.left)}</button>` : ''}</div>
      <h2 class="sheet-title">${esc(o.title)}</h2>
      <div class="nav-side right">${o.right ? `<button class="nav-btn bold" data-act="${esc(o.rightAct || '')}" id="sheetRight">${esc(o.right)}</button>` : ''}</div>
    </div>
    <div class="sheet-body" id="sheetBody">${body}</div>`;
  lastBody = body;
  onBack = o.onBack || null;
  if (!sheet.open) sheet.showModal();
  sheet.querySelector('.sheet-body').scrollTop = 0;
  return sheet;
}
/** Zeichnet ein offenes Fenster mit Live-Inhalt neu, aber nur wenn sich etwas geändert hat. */
export function refreshSheet() {
  if (!sheet.open || !liveBody) return;
  const body = liveBody();
  if (body === null) { closeSheet(); return; }
  if (body === lastBody) return;
  lastBody = body;
  const el = $('#sheetBody');
  const top = el.scrollTop;
  el.innerHTML = body;
  el.scrollTop = top;
}
export const sheetOpen = (id) => sheet.open && (!id || sheet.dataset.id === id);
export function closeSheet() { if (sheet.open) sheet.close(); }
sheet.addEventListener('close', () => {
  if (sheet.open) return; // das Ereignis kommt verzögert; inzwischen ist schon das nächste Fenster offen
  const fn = onSheetClose;
  onSheetClose = null; liveBody = null; onBack = null;
  fn?.();
  sheet.innerHTML = ''; sheet.dataset.id = '';
});
sheet.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) { if (onBack) onBack(); else closeSheet(); } });
// Tippen neben das Fenster schließt es – außer beim Eintragen, damit nichts verloren geht
sheet.addEventListener('click', (e) => { if (e.target === sheet && !sheet.dataset.id.startsWith('edit-')) closeSheet(); });

/* ---------- Alert / Bestätigen / Eingabe ---------- */
const alertEl = $('#alert');
/**
 * @param {{ title: string, message?: string, input?: string|null, placeholder?: string,
 *           buttons: { label: string, value: any, style?: 'strong'|'danger' }[] }} o
 * @returns {Promise<any>}  value des gedrückten Knopfs (bei Eingabe: der Text)
 */
export function alertBox(o) {
  return new Promise((resolve) => {
    alertEl.innerHTML = `
      <form method="dialog">
        <div class="alert-body">
          <h2 class="alert-title">${esc(o.title)}</h2>
          ${o.message ? `<p class="alert-msg">${esc(o.message)}</p>` : ''}
          ${o.input != null ? `<input class="alert-input" id="alertInput" type="${esc(o.type || 'text')}" value="${esc(o.input)}" placeholder="${esc(o.placeholder || '')}" autocomplete="${o.type === 'password' ? 'new-password' : 'off'}">` : ''}
        </div>
        <div class="alert-actions">${o.buttons.map((b, i) => `<button type="${b.value === null ? 'button' : 'submit'}" value="${i}" class="${b.style || ''}">${esc(b.label)}</button>`).join('')}</div>
      </form>`;
    // „Abbrechen“ ist kein Submit-Knopf, sonst würde die Return-Taste abbrechen statt sichern
    alertEl.querySelectorAll('button[type="button"]').forEach((b) => { b.onclick = () => alertEl.close(''); });
    alertEl.returnValue = '';
    alertEl.showModal();
    const input = $('#alertInput', alertEl);
    if (input) setTimeout(() => { input.focus(); input.select(); }, 60);
    alertEl.addEventListener('close', () => {
      const b = alertEl.returnValue === '' ? null : o.buttons[Number(alertEl.returnValue)];
      const cancelled = !b || b.value === null;
      resolve(cancelled ? null : input ? input.value.trim() : b.value);
      alertEl.returnValue = '';
    }, { once: true });
  });
}
export const confirmBox = (title, message, ok = 'OK', danger = false) =>
  alertBox({ title, message, buttons: [{ label: 'Abbrechen', value: null }, { label: ok, value: true, style: danger ? 'danger' : 'strong' }] });
export const promptBox = (title, value = '', ok = 'Sichern', placeholder = '', message = '') =>
  alertBox({ title, message, input: value, placeholder, buttons: [{ label: 'Abbrechen', value: null }, { label: ok, value: true, style: 'strong' }] });

/* ---------- Auswahlmenü ---------- */
const actEl = $('#actsheet');
/** @param {string} title @param {{ label: string, value: any, danger?: boolean }[]} options */
export function actionSheet(title, options, message = '') {
  return new Promise((resolve) => {
    actEl.innerHTML = `
      <form method="dialog">
        <div class="group">
          ${title || message ? `<div class="head">${title ? `<b>${esc(title)}</b>` : ''}${esc(message)}</div>` : ''}
          ${options.map((o, i) => `<button value="${i}" class="${o.danger ? 'danger' : ''}">${esc(o.label)}</button>`).join('')}
        </div>
        <div class="group"><button value="" class="cancel">Abbrechen</button></div>
      </form>`;
    actEl.returnValue = '';
    actEl.showModal();
    actEl.addEventListener('close', () => {
      const o = options[Number(actEl.returnValue === '' ? NaN : actEl.returnValue)];
      resolve(o ? o.value : null);
      actEl.returnValue = '';
    }, { once: true });
  });
}
actEl.addEventListener('click', (e) => { if (e.target === actEl) actEl.close(); });

/* ---------- Kurzmeldung ---------- */
let toastTimer = 0;
let toastAfter = null;
/** Zeigt eine Meldung; mit `undo` erscheint „Rückgängig“. `after` läuft, wenn die Meldung verschwindet, ohne dass rückgängig gemacht wurde. */
export function toast(message, { undo, after } = {}) {
  const prev = toastAfter; toastAfter = null; prev?.();
  $('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(message)}</span>${undo ? '<button type="button">Rückgängig</button>' : ''}`;
  document.body.append(el);
  toastAfter = after || null;
  clearTimeout(toastTimer);
  const remove = () => { el.remove(); const fn = toastAfter; toastAfter = null; fn?.(); };
  toastTimer = setTimeout(remove, undo ? 6000 : 3000);
  el.querySelector('button')?.addEventListener('click', async () => {
    clearTimeout(toastTimer); toastAfter = null; el.remove();
    await undo(); toast('Wiederhergestellt');
  });
}

/* ---------- Foto groß ---------- */
const lightbox = $('#lightbox');
export function showPhoto(src) { $('img', lightbox).src = src; lightbox.showModal(); }
lightbox.addEventListener('click', () => lightbox.close());

export const emptyState = (iconName, title, text) => `<div class="empty">${icon(iconName)}<b>${esc(title)}</b>${esc(text)}</div>`;
