/* Geldübergabe (jemand gibt jemandem Geld) und Geldeingang (Geld kommt bei
   jemandem an, gehört aber jemand anderem, z. B. Kindergeld).
   Beide verschieben nur den Stand zwischen zwei Personen und zählen nicht als Ausgabe. */
import { $, esc, eur, icon, parseCents, centsToInput, today, dateLabel } from './util.js';
import { state, member, memberName, activeMembers, me, isIncome, currentTransfers } from './state.js';
import { templateOf } from './series.js';
import { openSheet, closeSheet, sheetOpen, toast } from './ui.js';
import { save, newId } from './data.js';
import { saveInSeries, seriesSection, untilOptions } from './recurring.js';
import { notifyEntry } from './push.js';
import { cheer } from './cheer.js';
import { entryKinds } from './views.js';

let current = null; // { id, kind }

const select = (id, label, people, value) => `<label class="cell field"><span>${label}</span><select id="${id}">${people.map((m) => `<option value="${esc(m.id)}" ${m.id === value ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>${icon('chevronDown', 'chev')}</label>`;

/** @param {object} p  vorhandener Eintrag oder Vorgaben { kind, from, to, amount } */
export function openTransfer(p = {}) {
  const existing = p.id ? state.payments.find((x) => x.id === p.id) : null;
  const income = isIncome(p);
  const people = [...activeMembers()];
  for (const id of [p.from, p.to]) if (id && member(id) && !people.some((m) => m.id === id)) people.push(member(id));
  const from = p.from || me()?.id || people[0]?.id;
  const to = p.to || people.find((m) => m.id !== from)?.id;
  const series = existing && templateOf(state.payments, existing);
  current = { id: existing?.id || null, kind: income ? 'income' : 'transfer' };
  openSheet({
    id: 'edit-transfer',
    title: income ? 'Geldeingang' : 'Geldübergabe',
    left: 'Abbrechen', right: 'Sichern', rightAct: 'transfer-save',
    body: `${existing || p.amount ? '' : entryKinds(income ? 'income' : 'transfer')}
      <div class="amount-box"><input id="pAmount" inputmode="decimal" placeholder="0,00" value="${p.amount ? centsToInput(p.amount) : ''}" aria-label="Betrag in Euro" autocomplete="off"><div class="muted">Euro</div></div>
      ${income ? `<div class="section"><div class="list"><label class="cell"><input class="title-input" id="pTitle" placeholder="Was? z. B. Kindergeld" value="${esc(p.title || '')}" autocomplete="off" aria-label="Was"></label></div></div>` : ''}
      <div class="section"><div class="list">
        ${income ? select('pTo', 'Eingegangen bei', people, to) + select('pFrom', 'Gehört', people, from) : select('pFrom', 'Von', people, from) + select('pTo', 'An', people, to)}
        <label class="cell field"><span>Datum</span><input type="date" id="pDate" value="${esc(p.date || today())}"></label>
        ${series ? '' : `<label class="cell field"><span>Wiederholen</span><select id="pRepeat"><option value="">Nie</option><option value="monthly">Jeden Monat</option></select>${icon('chevronDown', 'chev')}</label>
        <label class="cell field" id="untilRow" hidden><span>Endet</span><select id="pUntil">${untilOptions()}</select>${icon('chevronDown', 'chev')}</label>`}
        <label class="cell field"><span>Notiz</span><input id="pNote" value="${esc(p.note || '')}" placeholder="z. B. bar, PayPal" autocomplete="off"></label>
      </div>
      <p class="section-foot" id="pInfo" role="status"></p></div>
      ${existing ? `${seriesSection('payments', existing)}<div class="section"><div class="list"><button class="cell destructive" data-act="delete-entry" data-col="payments" data-id="${esc(existing.id)}">Eintrag löschen</button></div></div>` : ''}`,
  });
  $('#sheetBody').addEventListener('input', explain);
  explain();
}

/** Sagt in einem Satz, was der Eintrag bewirkt. */
function explain() {
  if ($('#untilRow')) $('#untilRow').hidden = !$('#pRepeat').value;
  const from = memberName($('#pFrom').value);
  const to = memberName($('#pTo').value);
  const cents = parseCents($('#pAmount').value);
  const amount = cents > 0 ? eur(cents) : 'das Geld';
  $('#pInfo').textContent = from === to ? 'Wähle zwei verschiedene Personen.'
    : current.kind === 'income' ? `${to} hat ${amount} bekommen, es gehört aber ${from}. Damit sinken die Schulden von ${from}, oder ${from} bekommt es noch.`
      : `${from} gibt ${to} ${amount}. Damit sinken die Schulden von ${from}. Geschenktes Geld wie Taschengeld gehört nicht hierher.`;
}

/** Wartet, bis die gesicherte Zahlung in den Daten angekommen ist (höchstens 3 Sekunden). */
async function arrived(id, updatedAt) {
  for (let i = 0; i < 30; i += 1) {
    if (state.payments.some((p) => p.id === id && p.updatedAt === updatedAt)) return true;
    await new Promise((r) => { setTimeout(r, 100); });
  }
  return false;
}

export async function saveTransfer() {
  const from = $('#pFrom').value;
  const to = $('#pTo').value;
  const amount = parseCents($('#pAmount').value);
  const date = $('#pDate').value;
  const title = $('#pTitle')?.value.trim() || '';
  if (!(amount > 0)) { $('#pAmount').focus(); toast('Bitte einen Betrag eingeben.'); return; }
  if (current.kind === 'income' && !title) { $('#pTitle').focus(); toast('Bitte eintragen, was für Geld es ist.'); return; }
  if (from === to) { toast('Bitte zwei verschiedene Personen wählen.'); return; }
  if (!date) { toast('Bitte ein Datum wählen.'); return; }

  const old = current.id && state.payments.find((x) => x.id === current.id);
  const now = new Date().toISOString();
  const doc = {
    kind: current.kind, from, to, amount, date, note: $('#pNote').value.trim().slice(0, 200), group: old?.group || '',
    createdAt: old?.createdAt || now, createdBy: old?.createdBy || state.uid || '', updatedAt: now, updatedBy: state.uid || '',
  };
  if (title) doc.title = title.slice(0, 120);
  if (old?.settles) { doc.settles = old.settles; if (old.settlesFrom) doc.settlesFrom = old.settlesFrom; } // gehört weiter zu dieser Abrechnung
  if ($('#pRepeat')?.value) { doc.repeat = 'monthly'; if ($('#pUntil').value) doc.until = $('#pUntil').value; }

  $('#sheetRight').disabled = true;
  const { kind } = current;
  const owed = currentTransfers().length > 0;
  const id = current.id || newId('payments');
  const ok = old && templateOf(state.payments, old) ? await saveInSeries('payments', old, doc) : await save('payments', id, doc);
  const open = sheetOpen('edit-transfer');
  if (!ok) { if (open) $('#sheetRight').disabled = false; return; }
  if (open) closeSheet();
  notifyEntry('payments', doc, old ? 'geändert' : '');
  toast(doc.repeat ? 'Gesichert – kommt jetzt jeden Monat' : `${kind === 'income' ? title : `${memberName(from)} an ${memberName(to)}`}: ${eur(amount)} · ${dateLabel(date)}`);
  if (owed && await arrived(id, now) && !currentTransfers().length) cheer().catch(() => {}); // ohne Netz fehlt nur das Bild
}
