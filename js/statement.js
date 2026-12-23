/* Monatsabrechnung: erklärt, wie der Stand einer Person zustande kommt. */
import { esc, eur, icon, today, dayMonth, monthLabel, monthName } from './util.js';
import { member, memberName, me, expenses, payments, isIncome, byNewest } from './state.js';
import { countsOn, statement, effectOn } from './money.js';
import { addMonths, monthOf } from './series.js';
import { openSheet } from './ui.js';
import { entryRow, signed } from './views.js';

let shown = null; // { person, ym }

/** Der laufende Monat, oder der letzte, in dem für die Person etwas war: Ein leerer Monat erklärt nichts. */
function latestMonth(person) {
  const now = monthOf(today());
  const months = everything().filter((x) => effectOn(x, person)).map((x) => monthOf(countsOn(x))).filter((m) => m <= now).sort();
  return months[months.length - 1] || now;
}
export function openStatement(person, ym = latestMonth(person)) {
  shown = { person, ym };
  openSheet({ id: 'statement', title: `Abrechnung ${memberName(person)}`, left: 'Schließen', body });
}
export function stepStatement(n) { openStatement(shown.person, addMonths(shown.ym, n)); }
export const reopenStatement = () => openStatement(shown.person, shown.ym);

const everything = () => [...expenses(), ...payments()];
const line = (label, amount, sub = '') => `<div class="cell"><span class="cell-main"><span class="cell-title wrap">${label}</span>${sub ? `<span class="cell-sub">${sub}</span>` : ''}</span><span class="cell-amount">${signed(amount)}</span></div>`;

function moveLine(p, person) {
  const effect = effectOn(p, person);
  if (isIncome(p)) {
    const mine = p.from === person;
    return line(esc(p.title || 'Geldeingang'), effect, mine ? `liegt bei ${esc(memberName(p.to))}` : `gehört ${esc(memberName(p.from))}`);
  }
  return line(p.from === person ? `An ${esc(memberName(p.to))} gegeben` : `Von ${esc(memberName(p.from))} bekommen`, effect, [p.note && esc(p.note), p.settles && p.date > p.settles && `gezahlt am ${dayMonth(p.date)}`].filter(Boolean).join(' · '));
}

function body() {
  const { person, ym } = shown;
  if (!member(person)) return null;
  const s = statement(expenses(), payments(), person, ym);
  const isMe = me()?.id === person;
  const now = ym <= monthOf(today()) && !everything().some((x) => monthOf(countsOn(x)) > ym); // kommt später noch etwas, ist es nicht der Stand von jetzt
  const months = [monthOf(today()), ...everything().map((x) => monthOf(countsOn(x)))].sort();
  const entries = [...s.expenses.map((x) => ({ ...x, type: 'expense' })), ...s.moves.map((x) => ({ ...x, type: 'payment' }))].sort(byNewest);
  const verdict = s.closing > 0 ? (isMe ? 'bekommst du' : 'bekommt') : s.closing < 0 ? (isMe ? 'schuldest du' : 'schuldet') : 'ausgeglichen';
  return `
    <div class="period">
      <button class="step" data-act="statement-step" data-id="-1" aria-label="Monat davor" ${ym <= months[0] ? 'disabled' : ''}>${icon('chevronLeft')}</button>
      <h2>${monthLabel(ym)}</h2>
      <button class="step" data-act="statement-step" data-id="1" aria-label="Monat danach" ${ym >= months[months.length - 1] ? 'disabled' : ''}>${icon('chevron')}</button>
    </div>
    <div class="section"><div class="list">
      ${line(`Stand Anfang ${monthName(ym)}`, s.opening)}
      ${s.paid ? line(isMe ? 'Du hast ausgelegt' : 'Ausgelegt', s.paid, 'Einkäufe und Rechnungen bezahlt') : ''}
      ${s.share ? line(isMe ? 'Dein Anteil an Ausgaben' : 'Anteil an Ausgaben', -s.share) : ''}
      ${[...s.moves].sort((a, b) => a.date.localeCompare(b.date)).map((p) => moveLine(p, person)).join('')}
      <div class="cell total"><span class="cell-main"><span class="cell-title">${now ? 'Stand jetzt' : `Stand Ende ${monthName(ym)}`}</span><span class="cell-sub">${verdict}</span></span><span class="cell-amount">${s.closing > 0 ? `<span class="pos">+${eur(s.closing)}</span>` : signed(s.closing)}</span></div>
    </div>
    <p class="section-foot">Plus: ${isMe ? 'du bekommst' : 'bekommt'} Geld. Minus: ${isMe ? 'du schuldest' : 'schuldet'} Geld.</p></div>
    ${entries.length ? `<div class="section"><div class="section-head"><h2>Einträge</h2></div><div class="list">${entries.map(entryRow).join('')}</div></div>` : ''}`;
}
