/* Detailansicht einer Ausgabe. */
import { $, esc, eur, icon, catIcon, category, longDate, fmtNumber } from './util.js';
import { state, memberName, groupName } from './state.js';
import { openSheet } from './ui.js';
import { avatar } from './views.js';
import { openEditor } from './editor.js';
import { seriesSection } from './recurring.js';

const MODE_LABEL = { equal: 'gleichmäßig', shares: 'nach Anteilen', items: 'nach Artikeln', exact: 'nach Beträgen', percent: 'nach Prozent' };
const row = (title, value) => `<div class="cell"><span class="cell-main"><span class="cell-title">${title}</span></span><span class="cell-value">${esc(value)}</span></div>`;

/** @param {() => void} [onBack]  Woher die Ansicht geöffnet wurde; „Zurück“ führt wieder dorthin. */
export function openExpense(id, onBack) {
  openSheet({
    id: 'detail', title: 'Ausgabe', left: onBack ? 'Zurück' : 'Schließen', onBack,
    right: 'Bearbeiten', rightAct: 'edit-expense', body: () => detailBody(id),
  });
  $('#sheet').dataset.expense = id;
}
export function editOpenExpense() {
  const e = state.expenses.find((x) => x.id === $('#sheet').dataset.expense);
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
  const items = (e.items || []).map((i) => ({ ...i, on: i.on !== false, who: Array.isArray(i.who) ? i.who : i.who ? [i.who] : [] }));
  return `
    <div class="detail-head">${catIcon(e.cat)}<h2>${esc(e.title)}</h2><div class="detail-amount">${eur(e.amount)}</div></div>
    <div class="section"><div class="list">
      ${row('Bezahlt von', memberName(e.paidBy))}
      ${row('Datum', longDate(e.date))}
      ${row('Kategorie', category(e.cat).name)}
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
    </div>`;
}
