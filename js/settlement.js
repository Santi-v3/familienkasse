/* Begleichen: einen Monat oder Zeitraum abrechnen und alle Zahlungen auf einmal eintragen.
   Die Rechnung steht in settle.js. */
import { esc, eur, icon, chevron, today, monthName, dayMonth, periodName } from './util.js';
import { state, memberName, me, expenses, payments, changed, currentTransfers } from './state.js';
import { addMonths, dateIn, monthOf } from './series.js';
import { dueUntil, LAST_DAY, openIn, parseDay, settledUntil, settlementPayments } from './settle.js';
import { alertBox, openSheet, closeSheet, emptyState, share, toast } from './ui.js';
import { create, remove, saveSettings } from './data.js';
import { avatar, navRow, rangeFields } from './views.js';
import { notifyEntry } from './push.js';
import { cheer } from './cheer.js';

const simplify = () => Boolean(state.household?.settings?.simplify);
const openUntil = (to, from = '') => openIn(expenses(), payments(), { from, to, simplify: simplify() });

let S = null; // { mode: 'month' | 'today' | 'range', month, from, to, off }
const key = (t) => `${t.from}~${t.to}`;

/** @param {string} [until]  letzter Tag des Monats, der vorgeschlagen wird; sonst der letzte Monat */
export function openSettlement(until = '') {
  const month = until || dateIn(addMonths(monthOf(today()), -1), LAST_DAY);
  S = { mode: openUntil(month).transfers.length ? 'month' : 'today', month, from: `${monthOf(month)}-01`, to: month, off: new Set() };
  openSheet({ id: 'settle', title: 'Begleichen', left: 'Schließen', body });
}
export function setSettlement(fields) { Object.assign(S, { off: new Set() }, fields); changed(); }
export function togglePayment(k) { if (!S.off.delete(k)) S.off.add(k); changed(); }

function plan() {
  if (S.mode === 'range') return S.from && S.to && S.from <= S.to ? openUntil(S.to, S.from) : null;
  return openUntil(S.mode === 'month' ? S.month : today());
}
const title = ({ from, to }) => `Abrechnung ${periodName(from, to)}`;

function body() {
  const p = plan();
  const tabs = [['month', monthName(S.month)], ['today', 'Bis heute'], ['range', 'Zeitraum']];
  const list = p?.transfers || [];
  const chosen = list.filter((t) => !S.off.has(key(t)));
  const inside = p ? expenses().filter((e) => e.date >= p.from && e.date <= p.to) : [];
  // Haben sie einen Teil schon ohne Abrechnung bezahlt, steht der im Monat danach
  const freshStart = S.mode === 'month' && settledUntil(expenses(), [...payments(), ...chosen.map((t) => ({ ...t, date: p.to, settles: p.to }))]) >= S.month;
  const wider = p && S.mode === 'range' && (p.from !== S.from || p.to !== S.to);
  return `<div class="seg kinds">${tabs.map(([v, label]) => `<button type="button" class="${S.mode === v ? 'on' : ''}" aria-pressed="${S.mode === v}" data-act="settle-mode" data-id="${v}">${label}</button>`).join('')}</div>
    ${S.mode === 'range' ? `<div class="section">${rangeFields('b', S.from, S.to)}</div>` : ''}
    <div class="section">
      <div class="section-head"><h2>Wer zahlt wem?</h2></div>
      <div class="list">${!p ? emptyState('arrows', 'Zeitraum wählen', '„Von“ muss vor „Bis“ liegen.')
    : !list.length ? `<div class="cell"><span class="icon round" style="background:#34c759">${icon('check')}</span><span class="cell-main"><span class="cell-title">Alles beglichen</span></span></div>`
      : list.map((t) => `<button type="button" class="cell pay ${S.off.has(key(t)) ? '' : 'on'}" aria-pressed="${!S.off.has(key(t))}" data-act="settle-pick" data-id="${esc(key(t))}">
        <span class="check">${icon('check')}</span>${avatar(t.from, 's')}<span class="cell-main"><span class="cell-title wrap"><b>${esc(memberName(t.from))}</b> zahlt an <b>${esc(memberName(t.to))}</b></span></span>
        <span class="cell-amount">${eur(t.amount)}</span></button>`).join('')}</div>
      <p class="section-foot">${!p ? '' : wider ? `Ein Teil davon ist schon beglichen. Gerechnet wird darum ${p.from ? `vom ${dayMonth(p.from)} ` : ''}bis zum ${dayMonth(p.to)}.`
    : S.mode === 'range' ? 'Rechnet nur mit den Einträgen aus diesem Zeitraum.' : `Rechnet alles, was bis ${S.mode === 'today' ? 'heute' : `zum ${dayMonth(p.to)}`} noch offen ist.`}</p>
    </div>
    ${list.length ? `<div class="stack-btns">
      <button type="button" class="btn primary" data-act="settle-now" ${chosen.length ? '' : 'disabled'}>${icon('check')}Als bezahlt eintragen</button>
      <button type="button" class="btn" data-act="settle-share">${icon('share')}Abrechnung verschicken</button>
      <p class="section-foot">Gebt euch erst das Geld, bar oder per Überweisung. Danach hier eintragen${list.length > 1 ? ', alles auf einmal oder nur, was angehakt ist' : ''}. ${freshStart ? `Der ${monthName(addMonths(monthOf(S.month), 1))} fängt dann bei null an.` : ''}</p></div>` : ''}
    ${inside.length ? `<div class="section"><div class="list"><button type="button" class="cell" data-act="settle-entries"><span class="cell-main"><span class="cell-title">Ausgaben ansehen</span><span class="cell-sub">${inside.length === 1 ? '1 Ausgabe' : `${inside.length} Ausgaben`}${p.from ? '' : ` bis ${dayMonth(p.to)}`}</span></span><span class="cell-value">${eur(inside.reduce((s, e) => s + e.amount, 0))}</span>${chevron()}</button></div></div>` : ''}
    <div class="section"><div class="list">${settleDayField()}</div><p class="section-foot">An diesem Tag erinnert die App jeden Monat alle, die noch etwas offen haben.</p></div>`;
}

/** Trägt die angehakten Zahlungen ein. */
export async function settleNow() {
  const p = plan();
  const transfers = p.transfers.filter((t) => !S.off.has(key(t)));
  const entries = settlementPayments({ ...p, transfers }, { note: title(p), today: today(), now: new Date().toISOString(), uid: state.uid || '', payments: state.payments });
  closeSheet();
  const done = [];
  for (const { id, doc } of entries) {
    if (!(await create('payments', id, doc))) break;
    done.push(id); notifyEntry('payments', doc, '');
  }
  if (!done.length) return;
  toast(done.length === 1 ? 'Zahlung eingetragen' : `${done.length} Zahlungen eingetragen`, {
    undo: async () => { for (const id of done) if (!(await remove('payments', id))) return false; return true; },
  });
  await new Promise((r) => { setTimeout(r, 300); });
  if (!currentTransfers().length) cheer().catch(() => {}); // ohne Netz fehlt nur das Bild
}

export function shareSettlement() {
  const p = plan();
  const text = `${title(p)}:\n${p.transfers.map((t) => `${memberName(t.from)} zahlt an ${memberName(t.to)} ${eur(t.amount)}`).join('\n')}`;
  share({ text }, text, 'Abrechnung kopiert, jetzt z. B. in WhatsApp einfügen');
}
export function showSettledEntries() {
  const p = plan();
  state.filter = { q: '', cat: '_exp', people: [], group: '', month: '', range: true, from: p.from, to: p.to };
  closeSheet(); location.hash = 'eintraege'; changed();
}

/* ---------- Abrechnungstag der Gruppe ---------- */
const settleDay = () => { const n = state.household?.settings?.settleDay; return Number.isInteger(n) && n > 0 && n <= LAST_DAY ? n : 0; };
const dayName = (n) => (!n ? 'Keiner' : n === LAST_DAY ? 'Monatsende' : `am ${n}.`);
export const settleDayField = () => navRow('settle-day', 'Abrechnungstag', dayName(settleDay()));
export async function askSettleDay() {
  const now = settleDay();
  const explain = 'An diesem Tag erinnert die App jeden Monat alle, die noch etwas offen haben. Gib einen Tag von 1 bis 31 ein. 31 ist immer der letzte Tag im Monat. Leer heißt: kein fester Tag.';
  let input = now ? String(now) : ''; let message = explain; let day = null;
  while (day === null) {
    input = await alertBox({ title: 'Abrechnungstag', message, input, digits: 2, placeholder: 'z. B. 15', buttons: [{ label: 'Abbrechen', value: null }, { label: 'Sichern', value: true, style: 'strong' }] });
    if (input === null) return;
    day = parseDay(input);
    message = 'Das geht leider nicht. Bitte nur eine Zahl von 1 bis 31 eingeben, oder das Feld leer lassen.';
  }
  if (day !== now && await saveSettings({ settleDay: day })) toast(day ? `Erinnerung jeden Monat ${day === LAST_DAY ? 'am Monatsende' : `am ${day}.`}` : 'Kein fester Abrechnungstag mehr');
}

/** Hinweis auf der Übersicht ab dem Abrechnungstag, solange für die eigene Person noch etwas offen ist. */
export function dueCard() {
  if (!settleDay() || !me()) return '';
  const to = dueUntil(settleDay(), today());
  const mine = openUntil(to).transfers.filter((t) => t.from === me().id || t.to === me().id);
  if (!mine.length) return '';
  const words = mine.length === 1 ? (mine[0].from === me().id ? `Du zahlst ${esc(memberName(mine[0].to))} ${eur(mine[0].amount)}` : `${esc(memberName(mine[0].from))} zahlt dir ${eur(mine[0].amount)}`) : `${mine.length} Zahlungen mit dir sind noch offen`;
  return `<div class="section"><div class="list"><button class="cell has-icon" data-act="settle-period" data-id="${to}"><span class="icon" style="background:#ff9500">${icon('bell')}</span>
    <span class="cell-main"><span class="cell-title"><b>${monthName(to)} begleichen</b></span><span class="cell-sub">${words}</span></span>${chevron()}</button></div></div>`;
}
