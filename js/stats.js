/* Tab Statistik: die ganze Zusammenfassung. Ein Zeitraum zum Blättern, für alle oder eine Person,
   als Ring nach „Wofür“ oder „Wer“, darunter der Verlauf in denselben Farben. */
import { esc, eur, eurRound, icon, chevron, category, today, monthLabel, MONTHS_SHORT } from './util.js';
import { state, memberName, groupName, expenses } from './state.js';
import { addMonths, monthOf } from './series.js';
import { emptyState } from './ui.js';
import { avatar, categoryPart, einstein, entryRow, personPart, placeholder, selectChip, statsWords } from './views.js';
import { ringHtml, slices, spinRing } from './ring.js';

const PERIODS = [['month', 'Monat'], ['year', 'Jahr'], ['all', 'Gesamt']];
const sum = (list, value) => list.reduce((s, e) => s + value(e), 0);
const BY = [['what', 'Wofür'], ['who', 'Wer']];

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

let shown = { key: '', parts: [] }; // was gerade gezeichnet wurde
let played = { key: '', parts: [] }; // was zuletzt animiert wurde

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

  const months = new Set(list.map((e) => monthOf(e.date))).size;
  const average = period !== 'month' && months > 1 ? `Im Schnitt ${eurRound(total / months)} pro Monat` : '';

  const by = person ? 'what' : state.stats.by || 'what';
  const parts = by === 'who' ? slices(list, (e) => e.paidBy).map(personPart) : slices(list, (e) => category(e.cat).id, value).map(categoryPart);
  shown = { key: [period, at, person, group, by].join(), parts };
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
    <div class="section"><div class="recap">
      ${period === 'all' ? '<div class="period"><h2>Gesamt</h2></div>' : `<div class="period">
        <button class="step" data-act="stats-step" data-id="${-step}" aria-label="Früher">${icon('chevronLeft')}</button>
        <h2>${period === 'year' ? at.slice(0, 4) : monthLabel(at)}</h2>
        <button class="step" data-act="stats-step" data-id="${step}" aria-label="Später" ${atEnd ? 'disabled' : ''}>${icon('chevron')}</button></div>`}
      ${list.length ? `<div class="recap-body">
        ${ringHtml(parts, by === 'who' ? 'Wer hat bezahlt' : 'Wofür', `<b data-count="${total}">${eur(total)}</b><span>${person ? `Anteil von ${esc(memberName(person))}` : `${list.length} ${list.length === 1 ? 'Ausgabe' : 'Ausgaben'}`}</span>`)}
        <div class="recap-list">
          ${person ? '' : `<div class="seg">${BY.map(([v, l]) => `<button class="${by === v ? 'on' : ''}" aria-pressed="${by === v}" data-act="stats-by" data-id="${v}">${l}</button>`).join('')}</div>`}
          <div class="list">${by === 'who' ? whoRows(list, total) : whatRows(parts, total)}</div>
        </div></div>` : emptyState('chart', 'Keine Ausgaben', 'In diesem Zeitraum ist nichts eingetragen.')}
    </div>${by === 'who' && list.length ? '<p class="section-foot">Der Betrag ist, was die Person an der Kasse bezahlt hat. Der Anteil ist, was auf sie entfällt.</p>' : ''}</div>
    ${courseSection(all, { period, at, by, value, parts, average })}
    ${list.length ? `<div class="section"><div class="section-head"><h2>Größte Ausgaben</h2></div><div class="list">${biggest.map(entryRow).join('')}</div></div>` : ''}`;
}
const percent = (part, whole) => `<small>${Math.round((part / whole) * 100)} %</small>`;
const whatRows = (parts, total) => parts.map((p, i) => `
  <button class="cell has-icon" style="--i:${i}" data-act="stats-category" data-id="${esc(p.id)}">${p.badge}<span class="cell-main"><span class="cell-title">${esc(p.name)}</span></span>
    <span class="cell-amount">${eurRound(p.value)}${percent(p.value, total)}</span>${chevron()}</button>`).join('');
function whoRows(list, total) {
  const paid = {}; const used = {};
  for (const e of list) {
    paid[e.paidBy] = (paid[e.paidBy] || 0) + e.amount;
    for (const [id, c] of Object.entries(e.shares || {})) used[id] = (used[id] || 0) + c;
  }
  const people = [...new Set([...Object.keys(paid), ...Object.keys(used)])].sort((a, b) => (paid[b] || 0) - (paid[a] || 0));
  return people.map((id, i) => `
  <div class="cell" style="--i:${i}">${avatar(id)}<span class="cell-main"><span class="cell-title">${esc(memberName(id))}</span><span class="cell-sub">Anteil ${eurRound(used[id] || 0)}</span></span>
    <span class="cell-amount">${eurRound(paid[id] || 0)}${percent(paid[id] || 0, total)}</span></div>`).join('');
}
/** Säulen über die Zeit, gestapelt in den Farben des Rings. */
function courseSection(all, { period, at, by, value, parts, average }) {
  const cols = columns(all, period, at).map((c) => ({ ...c, list: all.filter(c.match) }));
  if (cols.filter((c) => c.list.length).length < 2) return '';
  const key = by === 'who' ? (e) => e.paidBy : (e) => category(e.cat).id;
  const make = by === 'who' ? personPart : categoryPart;
  // Gleiche Reihenfolge in jeder Säule: wie im Ring, dann alles, was es dort nicht gibt
  const order = [...new Set([...parts.map((p) => p.id), ...slices(all, key, value).map((p) => p.id)])];
  const values = cols.map((c) => sum(c.list, value));
  const top = Math.max(1, ...values);
  return `<div class="section"><div class="section-head"><h2>Verlauf</h2></div><div class="chart">
      ${average ? `<div class="chart-sub">${average}</div>` : ''}
      <div class="cols">${cols.map((c, i) => `
        <button class="col ${period !== 'month' ? 'all' : c.key === at ? 'cur' : ''}" style="--i:${i}" data-act="${c.act}" data-id="${c.key}" aria-label="${c.title}: ${eur(values[i])}">
          <b>${cols.length <= 6 && values[i] ? eurRound(values[i]) : ''}</b>
          <i style="height:${(values[i] / top) * 100}%">${slices(c.list, key, value).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)).map((p) => `<u style="flex:${p.value};background:${esc(make(p).color)}"></u>`).join('')}</i>
          <span>${cols.length > 6 && c.act === 'stats-month' ? c.label[0] : c.label}</span></button>`).join('')}</div>
    </div></div>`;
}

/** Nach dem Zeichnen: Ring und Säulen bewegen sich, wenn man den Tab öffnet oder etwas umschaltet, nicht bei jedem Abgleich. */
export function statsDrawn(root, entered) {
  const same = shown.key === played.key;
  root.classList.toggle('play', entered || !same);
  if (entered || !same) spinRing(root, shown.parts, { before: entered ? null : played.parts });
  played = shown;
}
