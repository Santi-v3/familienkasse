/* Daueraufträge in der Oberfläche: nachtragen, ändern, löschen, beenden, Liste. */
import { esc, eur, icon, chevron, cartIcon, today, monthLabel, monthName, clone } from './util.js';
import { state, memberName, leftIn, isIncome } from './state.js';
import {
  dueRecurrences, planEdit, planDelete, planEnd, planFor, templateOf, isRunning, seriesMonth, contentOf, monthOf, addMonths, upcoming, peopleIn,
} from './series.js';
import { openSheet, closeSheet, actionSheet, confirmBox, emptyState, toast } from './ui.js';
import { applyChanges, createIfMissing, isBatching, save, deletePhoto } from './data.js';
import { notifyEntry } from './push.js';
import { paymentTitle } from './views.js';

const COLS = ['expenses', 'payments'];
const thisMonth = () => monthOf(today());
const titleOf = (col, x) => (col === 'payments' ? paymentTitle(x) : x.title);

/* ---------- fällige Monate automatisch eintragen ---------- */
let running = false;
export async function syncRecurring() {
  if (running || isBatching() || !state.backend?.store.isFresh() || !COLS.every((c) => state.loaded.has(c))) return;
  running = true;
  try {
    for (const col of COLS) for (const { id, doc } of dueRecurrences(state[col], today())) await createIfMissing(col, id, doc);
  } finally { running = false; }
}

/* ---------- ändern ---------- */
/** Speichert einen Eintrag aus einer Serie; fragt bei Bedarf, ob künftige Monate mitgeändert werden. */
export async function saveInSeries(col, old, doc) {
  const template = templateOf(state[col], old);
  let scope = 'one';
  const relevant = (x) => JSON.stringify([Object.entries(contentOf(x)).filter(([k]) => k !== 'notes' && k !== 'note').sort(), x.date.slice(8)]);
  const later = state[col].some((x) => x.fromRepeat === template.id && seriesMonth(x) > seriesMonth(old));
  if (relevant(old) !== relevant(doc) && (isRunning(template, thisMonth()) || later)) {
    const month = monthName(seriesMonth(old));
    scope = await actionSheet('Dauerauftrag ändern', [
      { label: `Ab ${month} für alle Monate`, value: 'future' }, { label: `Nur ${month}`, value: 'one' },
    ], 'Frühere Monate bleiben, wie sie sind.');
    if (!scope) return false;
  }
  return Boolean(await applyChanges(col, planEdit(state[col], old.id, doc, scope)));
}

/* ---------- löschen ---------- */
export async function deleteEntry(col, id) {
  const x = state[col].find((y) => y.id === id);
  if (!x) return;
  const template = templateOf(state[col], x);
  let changes = [{ id, doc: null }];
  if (template) {
    const month = monthName(seriesMonth(x));
    const later = state[col].filter((y) => y.fromRepeat === template.id && seriesMonth(y) > seriesMonth(x)).length;
    const scope = await actionSheet('Dauerauftrag löschen', [
      { label: `Nur ${month}`, value: 'one', danger: true },
      ...(isRunning(template, thisMonth()) || later ? [{ label: `Ab ${month} alle`, value: 'future', danger: true }] : []),
    ], later ? `Bei „alle“ verschwinden auch ${later === 1 ? 'der spätere Eintrag' : `die ${later} späteren Einträge`}.` : '');
    if (!scope) return;
    changes = planDelete(state[col], id, scope);
  }
  else if (x.createdBy && x.createdBy !== state.uid) { // fremde Einträge nicht aus Versehen
    const by = state.members.find((m) => m.userId === x.createdBy)?.name;
    if (!(await confirmBox(`„${titleOf(col, x)}“ löschen?`, by ? `Den Eintrag hat ${by} gemacht. Er verschwindet bei allen.` : 'Der Eintrag verschwindet bei allen.', 'Löschen', true))) return;
  }
  const photos = changes.filter((c) => !c.doc).flatMap((c) => clone(state[col].find((y) => y.id === c.id)?.photos || []));
  const name = titleOf(col, x);
  closeSheet();
  const undo = await applyChanges(col, changes);
  if (!undo) return;
  notifyEntry(col, x, 'gelöscht');
  toast(`„${name}“ gelöscht`, { undo, after: () => photos.forEach(deletePhoto) });
}

/* ---------- beenden ---------- */
export async function endSeries(col, templateId) {
  const t = state[col].find((x) => x.id === templateId);
  if (!t || !(await confirmBox('Dauerauftrag beenden?', 'Alle bisherigen Einträge bleiben. Es kommen keine neuen mehr dazu.', 'Beenden', true))) return;
  const undo = await applyChanges(col, planEnd(state[col], templateId));
  if (undo) { toast('Dauerauftrag beendet', { undo }); return true; }
}

/** Abschnitt für Detail- und Bearbeiten-Fenster. */
export function seriesSection(col, x) {
  const t = templateOf(state[col], x);
  if (!t) return '';
  const { day } = planFor(t, thisMonth());
  const running = isRunning(t, thisMonth());
  return `<div class="section"><div class="list">
      <div class="cell"><span class="cell-main"><span class="cell-title">Dauerauftrag</span></span><span class="cell-value">${running ? `jeden Monat am ${day}.` : `beendet, bis ${monthLabel(t.until)}`}</span></div>
      ${running ? `<label class="cell field"><span>Endet</span><select data-until="${esc(t.id)}" data-col="${col}">${untilOptions(t.until)}</select>${icon('chevronDown', 'chev')}</label>
      <button type="button" class="cell destructive" data-act="end-series" data-col="${col}" data-id="${esc(t.id)}">Jetzt beenden</button>` : ''}
    </div></div>`;
}
/** Auswahl „Endet“: nie oder nach einem der nächsten 36 Monate. */
export function untilOptions(value = '') {
  const months = Array.from({ length: 36 }, (_, i) => addMonths(thisMonth(), i + 1));
  if (value && !months.includes(value)) months.push(value);
  return `<option value="">Nie</option>${months.sort().map((m) => `<option value="${esc(m)}" ${m === value ? 'selected' : ''}>nach ${monthLabel(m)}</option>`).join('')}`;
}
export async function setUntil(col, id, until) {
  const { id: _id, until: _old, ...t } = state[col].find((x) => x.id === id);
  if (await save(col, id, until ? { ...t, until } : t)) toast(until ? `Endet nach ${monthLabel(until)}` : 'Läuft ohne Ende weiter');
}

/** Wie viele laufende Daueraufträge rechnen mit dieser Person? */
export const seriesWith = (id) => COLS.flatMap((col) => upcoming(state[col], thisMonth())).filter((x) => peopleIn(x.fields).includes(id)).length;

/* ---------- Liste im Gruppe-Tab ---------- */
export function openSeriesList() {
  openSheet({ id: 'series', title: 'Daueraufträge', left: 'Schließen', body: listBody });
}
function listBody() {
  const all = COLS.flatMap((col) => upcoming(state[col], thisMonth()).map((x) => ({ col, ...x }))).sort((a, b) => a.day - b.day);
  const cost = all.filter((x) => x.col === 'expenses').reduce((s, x) => s + x.fields.amount, 0);
  return `<div class="section"><div class="list">${all.length ? all.map(({ col, t, fields, day }) => `
      <button class="cell has-icon" data-act="series-menu" data-col="${col}" data-id="${esc(t.id)}">
        ${col === 'expenses' ? cartIcon() : `<span class="icon round" style="background:${isIncome(fields) ? '#34c759' : 'var(--tint)'}">${icon(isIncome(fields) ? 'inbox' : 'arrows')}</span>`}
        <span class="cell-main"><span class="cell-title clamp2">${esc(titleOf(col, fields))}</span><span class="cell-sub">am ${day}.${t.until ? ` bis ${monthLabel(t.until)}` : ''} · ${col === 'expenses' ? `${esc(memberName(fields.paidBy))} zahlt` : isIncome(fields) ? `geht an ${esc(memberName(fields.to))}` : 'Übergabe'}</span>${leftIn(fields).length ? `<span class="cell-sub neg">rechnet noch mit ${esc(leftIn(fields).map(memberName).join(', '))}</span>` : ''}</span>
        <span class="cell-amount">${eur(fields.amount)}</span>${chevron()}</button>`).join('')
    : emptyState('repeat', 'Keine Daueraufträge', 'Stelle bei einem Geldeingang oder einer Geldübergabe „Wiederholen“ auf „Jeden Monat“, z. B. für Kindergeld.')}</div>
    ${cost ? `<p class="section-foot">Feste Ausgaben: ${eur(cost)} pro Monat.</p>` : ''}</div>`;
}
/** Neuester Eintrag einer Serie – dort ändert man Betrag oder Aufteilung. */
export const latestOf = (col, templateId) => state[col]
  .filter((x) => (x.id === templateId && !x.hidden) || x.fromRepeat === templateId)
  .sort((a, b) => seriesMonth(b).localeCompare(seriesMonth(a)))[0];

