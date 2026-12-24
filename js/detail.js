/* Detailansicht einer Ausgabe, unten mit den Nachrichten dazu. */
import { $, esc, eur, icon, cartIcon, longDate, fmtNumber } from './util.js';
import { state, me, memberName, groupName } from './state.js';
import { aboveKeyboard, actionSheet, openSheet, sheetOpen } from './ui.js';
import { avatar } from './views.js';
import { when } from './einstein.js';
import { deleteMessage, markRead, unread, writeMessage } from './messages.js';
import { MAX_TEXT, startsNew, threadOf } from './thread.js';
import { openEditor } from './editor.js';
import { seriesSection } from './recurring.js';

const sheet = $('#sheet');
const MODE_LABEL = { equal: 'gleichmäßig', shares: 'nach Anteilen', items: 'nach Artikeln', exact: 'nach Beträgen', percent: 'nach Prozent' };
const row = (title, value) => `<div class="cell"><span class="cell-main"><span class="cell-title">${title}</span></span><span class="cell-value">${esc(value)}</span></div>`;

/** @param {() => void} [onBack]  Woher die Ansicht geöffnet wurde; „Zurück“ führt wieder dorthin. */
export function openExpense(id, onBack) {
  openSheet({
    id: 'detail', title: 'Ausgabe', left: onBack ? 'Zurück' : 'Schließen', onBack,
    right: 'Bearbeiten', rightAct: 'edit-expense', body: () => detailBody(id), foot: writeField(id),
  });
  sheet.dataset.expense = id;
  const input = $('#sayIn');
  if (input) grow(input);
  shown = threadOf(state.comments, id).length;
  if (unread().some((t) => t.expense === id)) showThread();
  markRead(id);
}
export function editOpenExpense() {
  const e = state.expenses.find((x) => x.id === sheet.dataset.expense);
  if (e) openEditor(e);
}

function detailBody(id) {
  const e = state.expenses.find((x) => x.id === id && !x.hidden);
  if (!e) return null;
  const weights = ['shares', 'items'].includes(e.split?.mode) ? e.split.parts || {} : {};
  const by = state.members.find((m) => m.userId && m.userId === e.createdBy);
  const stampOf = (at) => esc(new Date(at).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }));
  const editor = state.members.find((m) => m.userId && m.userId === e.updatedBy);
  const edited = e.createdAt && e.updatedAt && new Date(e.updatedAt) - new Date(e.createdAt) > 1000;
  const split = e.split?.mode === 'items'; // sonst sind die Artikel nur zur Info da
  const thread = threadOf(state.comments, id);
  const items = (e.items || []).map((i) => ({ ...i, on: i.on !== false, who: Array.isArray(i.who) ? i.who : i.who ? [i.who] : [] }));
  return `
    <div class="detail-head">${cartIcon()}<h2>${esc(e.title)}</h2><div class="detail-amount">${eur(e.amount)}</div>
      ${thread.length ? `<button class="chip" data-act="show-thread">${icon('bubble')}${thread.length === 1 ? '1 Nachricht' : `${thread.length} Nachrichten`}</button>` : ''}</div>
    <div class="section"><div class="list">
      ${row('Bezahlt von', memberName(e.paidBy))}
      ${row('Datum', longDate(e.date))}
      ${e.group && groupName(e.group) ? row('Anlass', groupName(e.group)) : ''}
    </div></div>
    <div class="section">
      <div class="section-head"><h2>Aufteilung</h2><span class="muted small">${MODE_LABEL[e.split?.mode] || ''}</span></div>
      <div class="list">${Object.entries(e.shares || {}).sort((a, b) => b[1] - a[1]).map(([pid, v]) => `
        <div class="cell">${avatar(pid)}<span class="cell-main"><span class="cell-title">${esc(memberName(pid))}</span>
          ${weights[pid] != null ? `<span class="cell-sub">${fmtNumber(weights[pid])} ${weights[pid] === 1 ? 'Anteil' : 'Anteile'}</span>` : ''}</span>
          <span class="cell-amount">${eur(v)}</span></div>`).join('')}
      </div>
    </div>
    ${items.length ? `<div class="section"><div class="section-head"><h2>Artikel</h2></div><div class="list">${items.map((i) => `
      <div class="cell"><span class="cell-main"><span class="cell-title wrap ${i.on || !split ? '' : 'struck'}">${esc(i.name)}</span>
        <span class="cell-sub">${!split ? '' : !i.on ? `zahlt ${esc(memberName(e.paidBy))} selbst` : i.who.length ? esc(i.who.map(memberName).join(', ')) : 'alle'}</span></span>
        <span class="cell-value">${eur(i.price)}</span></div>`).join('')}</div></div>` : ''}
    ${e.notes ? `<div class="section"><div class="section-head"><h2>Notizen</h2></div><div class="list"><div class="cell notes">${esc(e.notes)}</div></div></div>` : ''}
    ${(e.photos || []).length ? `<div class="section"><div class="section-head"><h2>Fotos</h2></div><div class="list"><div class="photos">${e.photos.map((p) => `<figure><img data-photo="${esc(p)}" alt="Foto zur Ausgabe" data-act="zoom"></figure>`).join('')}</div></div></div>` : ''}
    ${seriesSection('expenses', e)}
    <div class="section">
      <div class="list"><button class="cell destructive" data-act="delete-entry" data-col="expenses" data-id="${esc(e.id)}">Eintrag löschen</button></div>
      <p class="section-foot center">${e.fromRepeat ? `${icon('repeat', 'inline')} Automatisch eingetragen` : `Eingetragen${by ? ` von ${esc(by.name)}` : ''}${e.createdAt ? ` am ${stampOf(e.createdAt)}` : ''}`}${edited ? `<br>Zuletzt geändert${editor ? ` von ${esc(editor.name)}` : ''} am ${stampOf(e.updatedAt)}` : ''}</p>
    </div>
    ${threadSection(thread)}`;
}

/* ---------- Nachrichten ---------- */
function threadSection(thread) {
  const mine = me()?.id;
  const now = new Date();
  const bubble = (c, i) => {
    const own = c.by === mine;
    const head = startsNew(c, thread[i - 1]) ? `<small>${own ? '' : `${avatar(c.by, 'xs')}<b>${esc(memberName(c.by))}</b>`}<span>${when(new Date(c.createdAt), now)}</span></small>` : '';
    const text = `<p>${esc(c.text)}</p>`;
    return `<div class="said ${own ? 'mine' : ''}">${head}${own ? `<button data-act="message-menu" data-id="${esc(c.id)}">${text}</button>` : text}</div>`;
  };
  return `<div class="section thread" id="thread"><div class="section-head"><h2>Nachrichten</h2></div>
    ${thread.length ? `<div class="says">${thread.map(bubble).join('')}</div>` : '<p class="section-foot">Eine Frage oder ein Hinweis zu dieser Ausgabe? Schreib unten etwas dazu. Alle in der Gruppe können es lesen.</p>'}</div>`;
}
const unsent = new Map(); // angefangener Text je Ausgabe, falls das Fenster vorher zugeht
const writeField = (id) => (me() ? `<form class="chat-form say" id="sayForm"><textarea id="sayIn" rows="1" maxlength="${MAX_TEXT}" placeholder="Nachricht schreiben" aria-label="Nachricht zu dieser Ausgabe" enterkeyhint="send">${esc(unsent.get(id) || '')}</textarea>
  <button type="submit" aria-label="Nachricht senden">${icon('arrowUp')}</button></form>` : '');
/** Das Feld wächst mit dem Text; die neueste Nachricht bleibt dabei zu sehen. */
function grow(input) {
  const before = nearEnd(60);
  input.style.height = 'auto'; input.style.height = `${input.scrollHeight + 1}px`;
  if (before) showThread();
}
const nearEnd = (distance) => { const body = $('#sheetBody'); return body.scrollTop > 0 && body.scrollHeight - body.scrollTop - body.clientHeight < distance; };

const typing = () => document.activeElement?.id === 'sayIn';
/** Zur neuesten Nachricht; ohne Nachrichten zur Überschrift. */
export function showThread() {
  const body = $('#sheetBody');
  body.scrollTop = body.scrollHeight;
}
const fit = aboveKeyboard(sheet, typing, showThread);
sheet.addEventListener('focusin', () => { if (typing()) { fit(); showThread(); } });

let shown = 0; // so viele Nachrichten standen beim letzten Zeichnen da
/** Nach jedem Zeichnen: Neues in Sicht holen und als gelesen merken, solange man wirklich hinschaut. */
export function threadDrawn() {
  if (!sheetOpen('detail') || document.visibilityState !== 'visible') return;
  const id = sheet.dataset.expense;
  const thread = threadOf(state.comments, id);
  if (thread.length > shown && (thread.at(-1).by === me()?.id || typing() || nearEnd(200))) showThread();
  shown = thread.length;
  markRead(id);
}
document.addEventListener('visibilitychange', threadDrawn);

async function sendMessage() {
  const input = $('#sayIn');
  const text = input.value.trim();
  const expense = state.expenses.find((x) => x.id === sheet.dataset.expense);
  if (!text || !expense) return;
  const put = (value) => { unsent.set(expense.id, value); if (input.isConnected) { input.value = value; grow(input); } };
  put('');
  const ok = await writeMessage(expense, text);
  if (!ok && !input.value) put(text); // nicht gesichert: der Text soll nicht verloren sein
}
sheet.addEventListener('submit', (e) => { if (e.target.id === 'sayForm') { e.preventDefault(); sendMessage(); } });
sheet.addEventListener('input', (e) => { if (e.target.id === 'sayIn') { grow(e.target); unsent.set(sheet.dataset.expense, e.target.value); } });
sheet.addEventListener('keydown', (e) => { if (e.target.id === 'sayIn' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendMessage(); } });

export async function messageMenu(el) {
  const c = state.comments.find((x) => x.id === el.dataset.id);
  if (!c) return;
  const start = c.text.length > 80 ? `${c.text.slice(0, 80)} …` : c.text;
  if (await actionSheet('Deine Nachricht', [{ label: 'Nachricht löschen', value: true, danger: true }], start)) deleteMessage(c.id);
}
