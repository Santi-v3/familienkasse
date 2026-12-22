/* Tab Statistik: ein Zeitraum zum Blättern, für alle oder eine Person. */
import { esc, eur, eurRound, icon, chevron, catIcon, category, today, monthLabel, monthName, MONTHS_SHORT } from './util.js';
import { state, memberName, groupName, expenses } from './state.js';
import { addMonths, monthOf } from './series.js';
import { emptyState } from './ui.js';
import { avatar, einstein, entryRow, placeholder, selectChip, statsWords } from './views.js';

const PERIODS = [['month', 'Monat'], ['year', 'Jahr'], ['all', 'Gesamt']];
const sum = (list, value) => list.reduce((s, e) => s + value(e), 0);
const bar = (part, whole, color) => `<span class="hbar"><i style="width:${whole ? (part / whole) * 100 : 0}%;background:${color}"></i></span>`;

/** Gewählter Monat; ohne Auswahl der laufende. */
export const statsMonth = () => state.stats.at || monthOf(today());

/** Säulen des Diagramms: Monate, oder Jahre bei langen Gesamtzeiträumen. */
function columns(list, period, at) {
  const month = (k) => ({ key: k, label: MONTHS_SHORT[Number(k.slice(5)) - 1], title: monthLabel(k), match: (e) => monthOf(e.date) === k, act: 'stats-month' });
  const range = (from, to) => { const out = []; for (let k = from; k <= to; k = addMonths(k, 1)) out.push(month(k)); return out; };
  if (period === 'month') {
    const now = monthOf(today());
    const end = addMonths(at, 2) < now ? addMonths(at, 2) : at > now ? at : now;
    return range(addMonths(end, -5), end);
  }
  if (period === 'year') return range(`${at.slice(0, 4)}-01`, `${at.slice(0, 4)}-12`);
  const all = list.map((e) => monthOf(e.date)).sort();
  if (!all.length) return [];
  const months = range(all[0], all[all.length - 1]);
  if (months.length <= 12) return months;
  const years = [...new Set(all.map((k) => k.slice(0, 4)))];
  return years.map((y) => ({ key: y, label: y, title: y, match: (e) => e.date.startsWith(y), act: 'stats-year' }));
}

export function statsView() {
  const wait = placeholder('Statistik');
  if (wait) return wait;
  const { period, person, group } = state.stats;
  const at = statsMonth();
  const value = (e) => (person ? e.shares?.[person] || 0 : e.amount);
  const all = expenses().filter((e) => (!group || e.group === group) && value(e) > 0);
  const inPeriod = (e) => period === 'all' || e.date.startsWith(period === 'year' ? at.slice(0, 4) : at);
  const list = all.filter(inPeriod);
  const total = sum(list, value);

  // Vergleich mit dem Zeitraum davor: nur die Zahl, denn der laufende Monat ist noch nicht vorbei
  const prevKey = period === 'month' ? addMonths(at, -1) : String(Number(at.slice(0, 4)) - 1);
  const prev = period === 'all' ? 0 : sum(all.filter((e) => e.date.startsWith(prevKey)), value);
  const months = new Set(list.map((e) => monthOf(e.date))).size;
  const facts = [
    `${list.length} ${list.length === 1 ? 'Ausgabe' : 'Ausgaben'}`,
    period === 'month' && prev ? `${monthName(prevKey)}: ${eurRound(prev)}` : '',
    period !== 'month' && months > 1 ? `im Schnitt ${eurRound(total / months)} pro Monat` : '',
  ].filter(Boolean).join(' · ');

  const cols = columns(all, period, at);
  const values = cols.map((c) => sum(all.filter(c.match), value));
  const top = Math.max(1, ...values);

  const byCat = {};
  for (const e of list) byCat[e.cat] = (byCat[e.cat] || 0) + value(e);
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const paid = {}; const used = {};
  for (const e of list) {
    paid[e.paidBy] = (paid[e.paidBy] || 0) + e.amount;
    for (const [id, c] of Object.entries(e.shares || {})) used[id] = (used[id] || 0) + c;
  }
  const people = [...new Set([...Object.keys(paid), ...Object.keys(used)])].sort((a, b) => (used[b] || 0) - (used[a] || 0));
  const pmax = Math.max(1, ...people.map((id) => Math.max(paid[id] || 0, used[id] || 0)));
  const biggest = [...list].sort((a, b) => value(b) - value(a)).slice(0, 5);

  const step = period === 'year' ? 12 : 1;
  const newest = [monthOf(today()), ...all.map((e) => monthOf(e.date))].sort().pop();
  const atEnd = period === 'year' ? at.slice(0, 4) >= newest.slice(0, 4) : at >= newest;
  return `<h1 class="large-title">Statistik</h1>
    <div class="seg-wrap"><div class="seg">${PERIODS.map(([v, l]) => `<button class="${period === v ? 'on' : ''}" aria-pressed="${period === v}" data-act="stats-period" data-id="${v}">${l}</button>`).join('')}</div></div>
    <div class="chips">
      ${selectChip('sPerson', person ? `Nur ${memberName(person)}` : 'Alle Personen', person, [['', 'Alle Personen'], ...state.members.map((m) => [m.id, `Nur ${m.name}`])])}
      ${state.groups.length ? selectChip('sGroup', group ? groupName(group) : 'Alle Anlässe', group, [['', 'Alle Anlässe'], ...state.groups.map((g) => [g.id, g.name])]) : ''}
    </div>
    ${einstein(statsWords(all, period, at, value))}
    <div class="section"><div class="chart">
      ${period === 'all' ? '<div class="period"><h2>Gesamt</h2></div>' : `<div class="period">
        <button class="step" data-act="stats-step" data-id="${-step}" aria-label="Früher">${icon('chevronLeft')}</button>
        <h2>${period === 'year' ? at.slice(0, 4) : monthLabel(at)}</h2>
        <button class="step" data-act="stats-step" data-id="${step}" aria-label="Später" ${atEnd ? 'disabled' : ''}>${icon('chevron')}</button></div>`}
      <div class="chart-total">${eur(total)}</div>
      <div class="chart-sub">${person ? `Anteil von ${esc(memberName(person))} · ` : ''}${facts}</div>
      ${cols.length ? `<div class="cols">${cols.map((c, i) => `
        <button class="col ${period === 'month' && c.key === at ? 'cur' : period !== 'month' ? 'all' : ''}" data-act="${c.act}" data-id="${c.key}" aria-label="${c.title}: ${eur(values[i])}">
          <b>${cols.length <= 6 && values[i] ? eurRound(values[i]) : ''}</b><i style="height:${(values[i] / top) * 100}%"></i><span>${cols.length > 6 && c.act === 'stats-month' ? c.label[0] : c.label}</span></button>`).join('')}</div>` : ''}
    </div></div>
    ${list.length ? `<div class="two-col">
      <div class="section">
        <div class="section-head"><h2>Wofür</h2></div>
        <div class="list">${cats.map(([id, v]) => `
          <button class="cell has-icon" data-act="stats-category" data-id="${esc(id)}">${catIcon(id)}<span class="cell-main"><span class="cell-title">${esc(category(id).name)}</span>${bar(v, cats[0][1], category(id).color)}</span>
            <span class="cell-amount">${eurRound(v)}<small>${Math.round((v / total) * 100)} %</small></span>${chevron()}</button>`).join('')}
        </div>
      </div>
      ${person ? '' : `<div class="section">
        <div class="section-head"><h2>Wer</h2></div>
        <div class="list">${people.map((id) => `
          <div class="cell">${avatar(id)}<span class="cell-main"><span class="cell-title">${esc(memberName(id))}</span>
            <span class="pp"><span>Anteil</span>${bar(used[id] || 0, pmax, '#ff9500')}<b>${eurRound(used[id] || 0)}</b>
            <span>bezahlt</span>${bar(paid[id] || 0, pmax, 'var(--tint)')}<b>${eurRound(paid[id] || 0)}</b></span></span></div>`).join('')}
        </div>
        <p class="section-foot">Anteil: was auf die Person entfällt. Bezahlt: was sie an der Kasse ausgelegt hat.</p>
      </div>`}
    </div>
    <div class="section"><div class="section-head"><h2>Größte Ausgaben</h2></div><div class="list">${biggest.map(entryRow).join('')}</div></div>`
    : `<div class="section"><div class="list">${emptyState('chart', 'Keine Ausgaben', 'In diesem Zeitraum ist nichts eingetragen.')}</div></div>`}`;
}
