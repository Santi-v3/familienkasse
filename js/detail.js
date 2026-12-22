/* Detailansicht einer Ausgabe und das Fenster für Ausgleichszahlungen. */
import { $, esc, eur, icon, catIcon, category, longDate, parseCents, centsToInput, today, fmtNumber, clone } from './util.js';
import { state, memberName, activeMembers, groupName, currentTransfers } from './state.js';
import { openSheet, closeSheet, sheetOpen, toast, confirmBox } from './ui.js';
import { save, patch, remove, newId, deletePhoto } from './data.js';
import { avatar } from './views.js';
import { openEditor } from './editor.js';

const MODE_LABEL = { equal: 'gleichmäßig', shares: 'nach Anteilen', items: 'nach Artikeln', exact: 'nach Beträgen', percent: 'nach Prozent' };

export function openExpense(id) {
  const e = state.expenses.find((x) => x.id === id);
  if (!e) { if (sheetOpen('detail')) closeSheet(); return; }
  const c = category(e.cat);
  const weights = e.split?.mode === 'shares' || e.split?.mode === 'items' ? e.split.parts || {} : null;
  const by = state.members.find((m) => m.userId && m.userId === e.createdBy);
  const template = e.fromRepeat ? state.expenses.find((x) => x.id === e.fromRepeat) : null;
  const items = (e.items || []).map((i) => ({ ...i, on: i.on !== false, who: Array.isArray(i.who) ? i.who : i.who ? [i.who] : [] }));

  const body = `
    <div class="detail-head">${catIcon(e.cat)}
      <h2>${esc(e.title)}</h2><div class="detail-amount">${eur(e.amount)}</div></div>
    <div class="section"><div class="list">
      <div class="cell"><span class="cell-main"><span class="cell-title">Bezahlt von</span></span><span class="cell-value">${esc(memberName(e.paidBy))}</span></div>
      <div class="cell"><span class="cell-main"><span class="cell-title">Datum</span></span><span class="cell-value">${esc(longDate(e.date))}</span></div>
      <div class="cell"><span class="cell-main"><span class="cell-title">Kategorie</span></span><span class="cell-value">${esc(c.name)}</span></div>
      ${e.group && groupName(e.group) ? `<div class="cell"><span class="cell-main"><span class="cell-title">Gruppe</span></span><span class="cell-value">${esc(groupName(e.group))}</span></div>` : ''}
      ${e.repeat === 'monthly' ? '<div class="cell"><span class="cell-main"><span class="cell-title">Wiederholen</span></span><span class="cell-value">Jeden Monat</span></div>' : ''}
    </div>${template ? `<p class="section-foot">Automatisch eingetragen aus dem Dauerauftrag „${esc(template.title)}“.</p>` : ''}</div>

    <div class="section">
      <div class="section-head"><h2>Aufteilung</h2><span class="muted small">${MODE_LABEL[e.split?.mode] || ''}</span></div>
      <div class="list">${Object.entries(e.shares || {}).sort((a, b) => b[1] - a[1]).map(([id, v]) => `
        <div class="cell">${avatar(id)}<span class="cell-main"><span class="cell-title">${esc(memberName(id))}</span>
          <span class="cell-sub">${weights && weights[id] != null ? `${fmtNumber(weights[id])} ${weights[id] === 1 ? 'Anteil' : 'Anteile'}` : ''}${id === e.paidBy ? '<span class="badge tint">hat bezahlt</span>' : ''}</span></span>
          <span class="cell-amount">${eur(v)}</span></div>`).join('')}
      </div>
    </div>

    ${items.length ? `<div class="section"><div class="section-head"><h2>Artikel</h2><span class="muted small">${items.length}</span></div><div class="list">${items.map((i) => `
      <div class="cell"><span class="cell-main"><span class="cell-title" style="${i.on ? '' : 'text-decoration:line-through;color:var(--label3)'}">${esc(i.name)}</span>
        <span class="cell-sub">${!i.on ? `zahlt ${esc(memberName(e.paidBy))} selbst` : i.who.length ? esc(i.who.map(memberName).join(', ')) : 'alle'}</span></span>
        <span class="cell-value">${eur(i.price)}</span></div>`).join('')}</div></div>` : ''}

    ${e.notes ? `<div class="section"><div class="section-head"><h2>Notizen</h2></div><div class="list"><div class="cell notes">${esc(e.notes)}</div></div></div>` : ''}
    ${(e.photos || []).length ? `<div class="section"><div class="section-head"><h2>Fotos</h2></div><div class="list"><div class="photos">${e.photos.map((p) => `<figure><img data-photo="${esc(p)}" alt="Foto zur Ausgabe" data-act="zoom"></figure>`).join('')}</div></div></div>` : ''}

    <div class="section">
      <div class="list"><button class="cell destructive" data-act="delete-expense" data-id="${esc(e.id)}">Ausgabe löschen</button></div>
      <p class="section-foot" style="text-align:center">${by ? `Eingetragen von ${esc(by.name)}` : e.fromRepeat ? 'Automatisch eingetragen' : 'Eingetragen'}${e.createdAt && !e.fromRepeat ? ' am ' + esc(new Date(e.createdAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })) : ''}</p>
    </div>`;

  // Bei Live-Änderungen nur neu zeichnen, wenn sich wirklich etwas geändert hat
  if (sheetOpen('detail') && $('#sheet').dataset.hash === body) return;
  const keepScroll = sheetOpen('detail') ? $('#sheetBody').scrollTop : 0;
  openSheet({ id: 'detail', title: '', left: 'Schließen', right: 'Bearbeiten', rightAct: 'edit-expense', body });
  $('#sheet').dataset.hash = body;
  $('#sheet').dataset.expense = e.id;
  $('#sheetBody').scrollTop = keepScroll;
}
export const editOpenExpense = () => {
  const e = state.expenses.find((x) => x.id === $('#sheet').dataset.expense);
  if (e) openEditor(e);
};

export async function deleteExpense(id) {
  const e = state.expenses.find((x) => x.id === id);
  if (!e) return;
  const isTemplate = e.repeat === 'monthly';
  if (isTemplate && !(await confirmBox('Dauerauftrag löschen?', 'Bereits eingetragene Monate bleiben erhalten, es kommen aber keine neuen mehr dazu.', 'Löschen', true))) return;
  closeSheet();
  const copy = clone(e); delete copy.id;
  // Bei einer Wiederholung zuerst den Monat in der Vorlage als „übersprungen“ merken,
  // sonst würde sie nach dem Löschen sofort wieder erzeugt.
  const tmpl = e.fromRepeat && state.expenses.find((x) => x.id === e.fromRepeat);
  if (tmpl && !(await patch('expenses', tmpl.id, { skip: [...new Set([...(tmpl.skip || []), e.date.slice(0, 7)])] }))) return;
  if (!(await remove('expenses', id))) return;
  toast(`„${e.title}“ gelöscht`, {
    undo: () => save('expenses', id, copy),
    after: () => (copy.photos || []).forEach(deletePhoto),
  });
}

/* ---------- Ausgleichszahlung ---------- */
export function openPayment(p = {}) {
  const people = activeMembers();
  const existing = p.id ? state.payments.find((x) => x.id === p.id) : null;
  const opt = (sel) => people.map((m) => `<option value="${esc(m.id)}" ${m.id === sel ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
  const from = p.from || people[0]?.id;
  const to = p.to || people.find((m) => m.id !== from)?.id;
  openSheet({
    id: 'payment',
    title: existing ? 'Ausgleichszahlung' : 'Zahlung eintragen',
    left: 'Abbrechen', right: 'Sichern', rightAct: 'payment-save',
    body: `
      <div class="amount-box"><input id="pAmount" inputmode="decimal" placeholder="0,00" value="${p.amount ? centsToInput(p.amount) : ''}" aria-label="Betrag in Euro"><div class="muted">Euro</div></div>
      <div class="section"><div class="list">
        <label class="cell field"><span>Von</span><select id="pFrom">${opt(from)}</select>${icon('chevronDown', 'chev')}</label>
        <label class="cell field"><span>An</span><select id="pTo">${opt(to)}</select>${icon('chevronDown', 'chev')}</label>
        <label class="cell field"><span>Datum</span><input type="date" id="pDate" value="${esc(p.date || today())}"></label>
        ${state.groups.length ? `<label class="cell field"><span>Gruppe</span><select id="pGroup"><option value="">Keine</option>${state.groups.map((g) => `<option value="${esc(g.id)}" ${g.id === (p.group ?? state.group) ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>${icon('chevronDown', 'chev')}</label>` : ''}
        <label class="cell field"><span>Notiz</span><input id="pNote" value="${esc(p.note || '')}" placeholder="z. B. bar, PayPal"></label>
      </div>
      <p class="section-foot">${existing ? '' : 'Trage hier ein, wenn jemand Geld zurückgegeben hat. Der Kontostand passt sich sofort an.'}</p></div>
      ${existing ? `<div class="section"><div class="list"><button class="cell destructive" data-act="delete-payment" data-id="${esc(existing.id)}">Zahlung löschen</button></div></div>` : ''}`,
  });
  $('#sheet').dataset.payment = existing?.id || '';
}

export async function savePayment() {
  const from = $('#pFrom').value;
  const to = $('#pTo').value;
  const amount = parseCents($('#pAmount').value);
  if (from === to) { toast('„Von“ und „An“ müssen verschiedene Personen sein.'); return; }
  if (!(amount > 0)) { $('#pAmount').focus(); toast('Bitte einen Betrag eingeben.'); return; }
  const id = $('#sheet').dataset.payment || newId('payments');
  const old = state.payments.find((x) => x.id === id);
  const doc = {
    from, to, amount, date: $('#pDate').value || today(), group: $('#pGroup')?.value || '',
    note: $('#pNote').value.trim().slice(0, 200),
    createdAt: old?.createdAt || new Date().toISOString(), createdBy: old?.createdBy || state.uid || '',
  };
  if (old?.demo) doc.demo = true;
  if (await save('payments', id, doc)) {
    closeSheet();
    toast(`${memberName(from)} → ${memberName(to)}: ${eur(amount)} eingetragen`);
  }
}

export async function deletePayment(id) {
  const p = state.payments.find((x) => x.id === id);
  if (!p) return;
  closeSheet();
  const copy = clone(p); delete copy.id;
  if (await remove('payments', id)) toast('Zahlung gelöscht', { undo: () => save('payments', id, copy) });
}

export function suggestPayment() {
  const t = currentTransfers()[0];
  openPayment(t || {});
}
