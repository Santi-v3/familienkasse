/* Die vier Tabs: Übersicht, Ausgaben, Statistik, Familie. */
import {
  $, esc, eur, eurRound, icon, chevron, catIcon, category, CATEGORIES, today, monthLabel, monthName, MONTHS_SHORT, dateLabel, fmtNumber,
} from './util.js';
import {
  state, member, memberName, memberColor, activeMembers, me, groupName, expenses, payments, byNewest,
  currentBalances, currentTransfers, monthTotal,
} from './state.js';
import { addMonths } from './money.js';
import { emptyState } from './ui.js';
import { installGuide } from './install.js';

/* ---------- gemeinsame Bausteine ---------- */
export const avatar = (id, size = '') => `<span class="av ${size}" style="background:${esc(memberColor(id))}">${esc((memberName(id)[0] || '?').toUpperCase())}</span>`;
const signed = (c) => `<span class="${c > 0 ? 'pos' : c < 0 ? 'neg' : 'muted'}">${c > 0 ? '+' : ''}${eur(c)}</span>`;

export function expenseRow(e) {
  const m = me();
  const mine = m ? (e.shares?.[m.id] || 0) : null;
  const photo = (e.photos || [])[0];
  const lead = photo ? `<img class="thumb" data-photo="${esc(photo)}" alt="">` : catIcon(e.cat);
  const extras = [
    e.repeat === 'monthly' || e.fromRepeat ? icon('repeat') : '',
    e.notes ? icon('note') : '',
    (e.photos || []).length ? icon('photo') : '',
    !state.group && e.group && groupName(e.group) ? `<span class="badge">${esc(groupName(e.group))}</span>` : '',
  ].join('');
  let hint = '';
  if (m) {
    if (e.paidBy === m.id) hint = `<small class="pos">du bekommst ${eur(e.amount - mine)}</small>`;
    else if (mine) hint = `<small>dein Anteil ${eur(mine)}</small>`;
  }
  return `<button class="cell has-icon" data-act="open-expense" data-id="${esc(e.id)}">
    ${lead}
    <span class="cell-main"><span class="cell-title clamp2">${esc(e.title)}</span><span class="cell-sub">${esc(memberName(e.paidBy))} · ${dateLabel(e.date)} ${extras}</span></span>
    <span class="cell-amount">${eur(e.amount)}${hint}</span>${chevron()}</button>`;
}
export function paymentRow(p) {
  return `<button class="cell has-icon" data-act="open-payment" data-id="${esc(p.id)}">
    <span class="icon round" style="background:var(--tint)">${icon('arrows')}</span>
    <span class="cell-main"><span class="cell-title">${esc(memberName(p.from))} an ${esc(memberName(p.to))}</span><span class="cell-sub">Ausgleich · ${dateLabel(p.date)}${p.note ? ' · ' + esc(p.note) : ''}</span></span>
    <span class="cell-amount">${eur(p.amount)}</span>${chevron()}</button>`;
}

export function groupChips() {
  if (!state.groups.length) return '';
  const groups = [...state.groups].sort((a, b) => String(a.name).localeCompare(b.name));
  return `<div class="chips" role="tablist" aria-label="Gruppe">
    <button class="chip ${!state.group ? 'on' : ''}" data-act="group" data-id="">Alle</button>
    ${groups.map((g) => `<button class="chip ${state.group === g.id ? 'on' : ''}" data-act="group" data-id="${esc(g.id)}">${esc(g.name)}</button>`).join('')}
  </div>`;
}

function onboarding() {
  return `<h1 class="large-title">Willkommen</h1>
    <p class="lead">Leg zuerst an, wer mitmacht. Danach könnt ihr Ausgaben eintragen und seht, wer wem etwas schuldet.</p>
    <div class="section"><div class="list">
      <button class="cell action" data-act="add-member">${icon('plusCircle', 'chev-none')}<span class="cell-main"><span class="cell-title">Familienmitglied hinzufügen</span></span></button>
    </div><p class="section-foot">Zum Beispiel: Mama, Papa, Lena, Jonas. Mehrere Namen kannst du mit Komma trennen.</p></div>`;
}
const loading = () => `<div class="empty"><span class="spin" style="margin:0 auto 12px;width:1.6rem;height:1.6rem"></span>Lade Daten …</div>`;

/* ---------- Übersicht ---------- */
export function overview() {
  if (!state.loaded.has('members')) return `<h1 class="large-title">Übersicht</h1>${loading()}`;
  if (!activeMembers().length) return onboarding();

  const net = currentBalances();
  const transfers = currentTransfers();
  const m = me();
  const ym = today().slice(0, 7);
  const cur = monthTotal(ym);
  const prev = monthTotal(addMonths(ym, -1));
  const change = prev ? Math.round(((cur - prev) / prev) * 100) : null;
  const open = transfers.reduce((s, t) => s + t.amount, 0);

  let hero;
  if (m) {
    const v = net[m.id] || 0;
    hero = `<div class="hero"><div class="hero-label">Dein Stand, ${esc(m.name)}</div>
      <div class="hero-amount ${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}">${v === 0 ? '0,00 €' : eur(Math.abs(v))}</div>
      <div class="hero-sub">${v > 0 ? 'bekommst du von der Familie' : v < 0 ? 'schuldest du der Familie' : 'Alles ausgeglichen'}</div></div>`;
  } else {
    const unclaimed = state.uid ? activeMembers().filter((x) => !x.userId) : [];
    hero = `<div class="hero"><div class="hero-label">Ausgaben im ${monthName(ym)}</div>
      <div class="hero-amount">${eur(cur)}</div>
      ${unclaimed.length ? `<div class="hero-sub">Wer bist du? Tippe deinen Namen an:</div>
        <div class="hero-pick">${unclaimed.map((x) => `<button class="chip" data-act="claim" data-id="${esc(x.id)}">${avatar(x.id, 's')} ${esc(x.name)}</button>`).join('')}</div>` : ''}</div>`;
  }

  const max = Math.max(1, ...Object.values(net).map(Math.abs));
  const people = Object.keys(net).filter((id) => member(id) && (!member(id).archived || net[id])).sort((a, b) => net[b] - net[a]);
  const recent = [...expenses().map((e) => ({ ...e, kind: 'e' })), ...payments().map((p) => ({ ...p, kind: 'p' }))].sort(byNewest).slice(0, 5);

  return `<h1 class="large-title">Übersicht</h1>
    ${groupChips()}
    ${hero}
    <div class="actions">
      <button class="btn primary" data-act="new-expense">${icon('plus')}Ausgabe</button>
      <label class="btn">${icon('camera')}Bon scannen<input type="file" accept="image/*" id="quickScan" hidden></label>
    </div>
    <div class="stat-row">
      <div class="stat"><div class="stat-label">${monthName(ym)}</div><div class="stat-value">${eurRound(cur)}</div>
        <div class="stat-sub">${change === null ? 'ausgegeben' : `<span class="${change > 0 ? 'neg' : 'pos'}">${change > 0 ? '+' : ''}${change} %</span> zum Vormonat`}</div></div>
      <div class="stat"><div class="stat-label">Offen</div><div class="stat-value">${eurRound(open)}</div>
        <div class="stat-sub">${transfers.length ? `${transfers.length} ${transfers.length === 1 ? 'Zahlung' : 'Zahlungen'} nötig` : 'alles ausgeglichen'}</div></div>
    </div>
    <div class="two-col">
      <div class="section">
        <div class="section-head"><h2>Ausgleichen</h2></div>
        <div class="list">${transfers.length ? transfers.map((t) => `
          <button class="cell" data-act="settle" data-from="${esc(t.from)}" data-to="${esc(t.to)}" data-amount="${t.amount}">
            ${avatar(t.from, 's')}<span class="cell-main"><span class="cell-title wrap"><b>${esc(memberName(t.from))}</b> zahlt an <b>${esc(memberName(t.to))}</b></span></span>
            <span class="cell-amount">${eur(t.amount)}</span>${chevron()}</button>`).join('')
          : `<div class="cell"><span class="icon round" style="background:#34c759">${icon('check')}</span><span class="cell-main"><span class="cell-title">Alles ausgeglichen</span></span></div>`}
        </div>
        ${transfers.length ? '<p class="section-foot">Antippen, wenn das Geld überwiesen oder bar gegeben wurde.</p>' : ''}
      </div>
      <div class="section">
        <div class="section-head"><h2>Kontostand</h2></div>
        <div class="list">${people.map((id) => `
          <div class="cell">${avatar(id)}<span class="cell-main"><span class="cell-title">${esc(memberName(id))}</span>
            <span class="bal-bar" aria-hidden="true"><i style="width:${(Math.abs(net[id]) / max) * 100}%;background:${net[id] >= 0 ? 'var(--pos)' : 'var(--neg)'}"></i></span></span>
            <span class="cell-amount">${signed(net[id])}</span></div>`).join('')}
        </div>
        <p class="section-foot">Plus bekommt Geld, Minus schuldet Geld.</p>
      </div>
    </div>
    <div class="section">
      <div class="section-head"><h2>Zuletzt</h2><a class="link" href="#ausgaben">Alle anzeigen</a></div>
      <div class="list">${recent.length ? recent.map((x) => (x.kind === 'e' ? expenseRow(x) : paymentRow(x))).join('') : emptyState('doc', 'Noch keine Ausgaben', 'Tippe oben auf „Ausgabe“.')}</div>
    </div>`;
}

/* ---------- Ausgaben ---------- */
export function expensesView(root) {
  if (!state.loaded.has('members')) { root.innerHTML = `<h1 class="large-title">Ausgaben</h1>${loading()}`; root.dataset.built = ''; return; }
  if (!activeMembers().length) { root.innerHTML = onboarding(); root.dataset.built = ''; return; }
  // Gerüst nur einmal bauen, damit das Suchfeld beim Tippen den Fokus behält
  if (root.dataset.built !== '1') {
    root.innerHTML = `<h1 class="large-title">Ausgaben</h1>
      <div id="xGroups"></div>
      <label class="search">${icon('search')}<input type="search" id="q" placeholder="Suchen" aria-label="Ausgaben durchsuchen" autocomplete="off"></label>
      <div class="chips" id="xFilters"></div>
      <div id="xList"></div>`;
    root.dataset.built = '1';
    $('#q', root).value = state.filter.q;
  }
  $('#xGroups', root).innerHTML = groupChips();
  const f = state.filter;
  const months = [...new Set([...expenses(), ...payments()].map((x) => x.date.slice(0, 7)))].sort().reverse();
  const selectChip = (id, label, value, options) => `
    <label class="chip select ${value ? 'on' : ''}">${esc(label)} ${icon('chevronDown')}
      <select id="${id}" aria-label="${esc(label)}">${options.map(([v, l]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  $('#xFilters', root).innerHTML = [
    selectChip('fCat', f.cat === '_pay' ? 'Ausgleich' : f.cat ? category(f.cat).name : 'Kategorie', f.cat, [['', 'Alle Kategorien'], ['_pay', 'Nur Ausgleichszahlungen'], ...CATEGORIES.map((c) => [c.id, c.name])]),
    selectChip('fPerson', f.person ? memberName(f.person) : 'Person', f.person, [['', 'Alle Personen'], ...state.members.map((x) => [x.id, x.name])]),
    selectChip('fMonth', f.month ? monthLabel(f.month) : 'Monat', f.month, [['', 'Alle Monate'], ...months.map((k) => [k, monthLabel(k)])]),
    f.cat || f.person || f.month ? '<button class="chip" data-act="clear-filter">Zurücksetzen</button>' : '',
  ].join('');
  drawExpenseList();
}
export function drawExpenseList() {
  const el = $('#xList'); if (!el) return;
  const f = state.filter;
  const q = f.q.trim().toLowerCase();
  let rows = [];
  if (f.cat !== '_pay') {
    rows.push(...expenses()
      .filter((e) => (!f.cat || e.cat === f.cat) && (!f.person || e.paidBy === f.person || e.shares?.[f.person] > 0))
      .map((e) => ({ ...e, kind: 'e' })));
  }
  if (!f.cat || f.cat === '_pay') {
    rows.push(...payments().filter((p) => !f.person || p.from === f.person || p.to === f.person).map((p) => ({ ...p, kind: 'p' })));
  }
  if (f.month) rows = rows.filter((r) => r.date.startsWith(f.month));
  if (q) {
    rows = rows.filter((r) => [r.title, r.notes, r.note, category(r.cat).name, memberName(r.paidBy || r.from), r.to ? memberName(r.to) : '', ...(r.items || []).map((i) => i.name)]
      .join(' ').toLowerCase().includes(q));
  }
  rows.sort(byNewest);
  const byMonth = new Map();
  for (const r of rows) {
    const k = r.date.slice(0, 7);
    if (!byMonth.has(k)) byMonth.set(k, []);
    byMonth.get(k).push(r);
  }
  el.innerHTML = rows.length ? [...byMonth].map(([k, list]) => `
    <div class="section">
      <div class="month-head"><h2>${monthLabel(k)}</h2><span>${eur(list.filter((r) => r.kind === 'e').reduce((s, r) => s + r.amount, 0))}</span></div>
      <div class="list">${list.map((r) => (r.kind === 'e' ? expenseRow(r) : paymentRow(r))).join('')}</div>
    </div>`).join('')
    : `<div class="section"><div class="list">${emptyState('search', 'Nichts gefunden', q || f.cat || f.person || f.month ? 'Versuch es mit einem anderen Suchwort oder Filter.' : 'Noch keine Ausgaben eingetragen.')}</div></div>`;
}

/* ---------- Statistik ---------- */
const RANGES = [['month', 'Monat'], ['3m', '3 Monate'], ['12m', '12 Monate'], ['all', 'Alles']];
function rangeStart(range, ym) {
  if (range === 'month') return ym;
  if (range === '3m') return addMonths(ym, -2);
  if (range === '12m') return addMonths(ym, -11);
  return '0000-00';
}
export function statsView() {
  if (!state.loaded.has('members')) return `<h1 class="large-title">Statistik</h1>${loading()}`;
  const ym = today().slice(0, 7);
  const start = rangeStart(state.range, ym);
  const all = expenses();
  const list = all.filter((e) => e.date.slice(0, 7) >= start);
  const total = list.reduce((s, e) => s + e.amount, 0);
  const first = all.map((e) => e.date.slice(0, 7)).sort()[0] || ym;

  // Monatssäulen
  const from = state.range === 'all' ? (first < addMonths(ym, -5) ? first : addMonths(ym, -5)) : addMonths(ym, state.range === '12m' ? -11 : -5);
  const months = [];
  for (let k = from; k <= ym; k = addMonths(k, 1)) months.push(k);
  const shown = months.slice(-24);
  const values = shown.map(monthTotal);
  const top = Math.max(1, ...values);
  let monthsInRange = 0;
  for (let k = list.length ? list.map((e) => e.date.slice(0, 7)).sort()[0] : ym; k <= ym; k = addMonths(k, 1)) monthsInRange += 1;

  // Kategorien
  const byCat = {};
  for (const e of list) byCat[e.cat] = (byCat[e.cat] || 0) + e.amount;
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);

  // Personen
  const paid = {}; const used = {};
  for (const e of list) {
    paid[e.paidBy] = (paid[e.paidBy] || 0) + e.amount;
    for (const [id, c] of Object.entries(e.shares || {})) used[id] = (used[id] || 0) + c;
  }
  const people = [...new Set([...Object.keys(paid), ...Object.keys(used)])].sort((a, b) => (used[b] || 0) - (used[a] || 0));
  const pmax = Math.max(1, ...people.map((id) => Math.max(paid[id] || 0, used[id] || 0)));
  const biggest = [...list].sort((a, b) => b.amount - a.amount).slice(0, 5);
  const label = { month: `im ${monthName(ym)}`, '3m': 'in den letzten 3 Monaten', '12m': 'in den letzten 12 Monaten', all: 'insgesamt' }[state.range];

  return `<h1 class="large-title">Statistik</h1>
    ${groupChips()}
    <div class="seg-wrap"><div class="seg" role="tablist">${RANGES.map(([v, l]) => `<button role="tab" aria-selected="${state.range === v}" class="${state.range === v ? 'on' : ''}" data-act="range" data-id="${v}">${l}</button>`).join('')}</div></div>
    <div class="section">
      <div class="chart">
        <div class="chart-total">${eur(total)}</div>
        <div class="chart-sub">ausgegeben ${label} · ${list.length} ${list.length === 1 ? 'Ausgabe' : 'Ausgaben'}${state.range !== 'month' && list.length ? ` · Ø ${eurRound(total / Math.max(1, monthsInRange))} pro Monat` : ''}</div>
        <div class="cols" role="img" aria-label="Ausgaben pro Monat">${shown.map((k, i) => `
          <div class="col ${k === ym ? 'cur' : ''}" title="${monthLabel(k)}: ${eur(values[i])}"><i style="height:${(values[i] / top) * 100}%"></i><span>${MONTHS_SHORT[Number(k.slice(5)) - 1].slice(0, shown.length > 12 ? 1 : 3)}</span></div>`).join('')}
        </div>
      </div>
    </div>
    <div class="two-col">
      <div class="section">
        <div class="section-head"><h2>Nach Kategorie</h2></div>
        <div class="list">${cats.length ? cats.map(([id, v]) => `
          <div class="cell has-icon">${catIcon(id)}<span class="cell-main"><span class="cell-title">${esc(category(id).name)}</span>
            <span class="hbar"><i style="width:${(v / cats[0][1]) * 100}%;background:${category(id).color}"></i></span></span>
            <span class="cell-amount">${eurRound(v)}<small>${Math.round((v / total) * 100)} %</small></span></div>`).join('') : emptyState('chart', 'Keine Ausgaben', 'In diesem Zeitraum wurde nichts eingetragen.')}
        </div>
      </div>
      <div class="section">
        <div class="section-head"><h2>Pro Person</h2></div>
        <div class="list">${people.length ? people.map((id) => `
          <div class="cell">${avatar(id)}<span class="cell-main"><span class="cell-title">${esc(memberName(id))}</span>
            <span class="pp"><span>bezahlt</span><i style="width:${((paid[id] || 0) / pmax) * 100}%;background:var(--tint)"></i><b>${eurRound(paid[id] || 0)}</b>
            <span>Anteil</span><i style="width:${((used[id] || 0) / pmax) * 100}%;background:#ff9500"></i><b>${eurRound(used[id] || 0)}</b></span></span></div>`).join('') : emptyState('people', 'Keine Daten', '')}
        </div>
        <p class="section-foot">„Bezahlt“ ist, was jemand ausgelegt hat. „Anteil“ ist, was davon auf ihn entfällt.</p>
      </div>
    </div>
    ${biggest.length ? `<div class="section"><div class="section-head"><h2>Größte Ausgaben</h2></div><div class="list">${biggest.map(expenseRow).join('')}</div></div>` : ''}`;
}

/* ---------- Familie ---------- */
export function familyView() {
  if (!state.loaded.has('members')) return `<h1 class="large-title">Familie</h1>${loading()}`;
  const m = me();
  const members = [...state.members].sort((a, b) => (a.archived ? 1 : 0) - (b.archived ? 1 : 0) || (a.order ?? 0) - (b.order ?? 0));
  const unclaimed = state.uid && !m ? activeMembers().filter((x) => !x.userId) : [];
  const demo = [...state.members, ...state.groups, ...state.expenses, ...state.payments].some((x) => x.demo);
  const count = (gid) => state.expenses.filter((e) => e.group === gid).length;

  return `<h1 class="large-title">Familie</h1>
    ${unclaimed.length ? `<div class="section"><div class="section-head"><h2>Wer bist du?</h2></div><div class="list">
      ${unclaimed.map((x) => `<button class="cell" data-act="claim" data-id="${esc(x.id)}">${avatar(x.id)}<span class="cell-main"><span class="cell-title">${esc(x.name)}</span></span><span class="cell-value">Das bin ich</span>${chevron()}</button>`).join('')}
      </div><p class="section-foot">Dann zeigt dir die Übersicht direkt, was du bekommst oder schuldest.</p></div>` : ''}
    <div class="section">
      <div class="section-head"><h2>Mitglieder</h2></div>
      <div class="list">
        ${members.map((x) => `<button class="cell" data-act="member" data-id="${esc(x.id)}">${avatar(x.id)}
          <span class="cell-main"><span class="cell-title">${esc(x.name)}</span>${x.userId && x.userId === state.uid ? '<span class="cell-sub"><span class="badge tint">Du</span></span>' : x.archived ? '<span class="cell-sub">archiviert</span>' : ''}</span>${chevron()}</button>`).join('')}
        <button class="cell action" data-act="add-member">${icon('plusCircle', 'chev-none')}<span class="cell-main"><span class="cell-title">Mitglied hinzufügen</span></span></button>
      </div>
    </div>
    <div class="section">
      <div class="section-head"><h2>Einladen</h2></div>
      <div class="list">
        <div class="cell"><span class="cell-main"><span class="cell-sub">Einladungscode</span><span class="cell-title" style="font-size:1.5rem;font-weight:700;letter-spacing:.12em">${esc(state.household?.invite_code || '–')}</span></span></div>
        <button class="cell action" data-act="share-invite">${icon('share', 'chev-none')}<span class="cell-main"><span class="cell-title">Einladung senden</span></span></button>
      </div>
      <p class="section-foot">Schickt Link, Installations-Anleitung und Code z. B. per WhatsApp. Wer den Code eingibt, sieht alle Daten eurer Familie.</p>
    </div>
    <div class="section">
      <div class="section-head"><h2>Als App installieren</h2></div>
      <div class="list">${installGuide()}
        <button class="cell action" data-act="share-video">${icon('share', 'chev-none')}<span class="cell-main"><span class="cell-title">Anleitung als Video senden</span></span></button>
      </div>
      <p class="section-foot">Auf dem Home-Bildschirm läuft die Familienkasse im Vollbild und man bleibt angemeldet.</p>
    </div>
    <div class="section">
      <div class="section-head"><h2>Gruppen</h2></div>
      <div class="list">
        ${state.groups.map((g) => `<button class="cell" data-act="group-menu" data-id="${esc(g.id)}"><span class="icon" style="background:#8e8e93">${icon('tag')}</span>
          <span class="cell-main"><span class="cell-title">${esc(g.name)}</span></span><span class="cell-value">${count(g.id)}</span>${chevron()}</button>`).join('')}
        <button class="cell action" data-act="add-group">${icon('plusCircle', 'chev-none')}<span class="cell-main"><span class="cell-title">Gruppe hinzufügen</span></span></button>
      </div>
      <p class="section-foot">Zum Beispiel „Haushalt“ oder „Urlaub 2026“. Oben in Übersicht, Ausgaben und Statistik kannst du nach Gruppe filtern.</p>
    </div>
    <div class="section">
      <div class="list">
        <button class="cell" data-act="rename-household"><span class="cell-main"><span class="cell-title">Name der Familie</span></span><span class="cell-value">${esc(state.household?.name || '')}</span>${chevron()}</button>
        <button class="cell" data-act="export"><span class="cell-main"><span class="cell-title">Als Tabelle exportieren (CSV)</span></span>${chevron()}</button>
        ${demo ? '<button class="cell" data-act="clear-demo"><span class="cell-main"><span class="cell-title" style="color:var(--red)">Beispieldaten entfernen</span></span></button>' : ''}
      </div>
    </div>
    <div class="section">
      <div class="list"><button class="cell destructive" data-act="logout">Abmelden</button></div>
      <p class="section-foot" style="text-align:center">Angemeldet als ${esc(state.email)}</p>
    </div>`;
}

export const fmtShare = (n) => `${fmtNumber(n)} ${n === 1 ? 'Anteil' : 'Anteile'}`;
