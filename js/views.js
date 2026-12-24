/* Die Tabs Übersicht, Einträge und Gruppe (Statistik: stats.js). */
import { $, esc, eur, eurRound, icon, chevron, cartIcon, today, monthLabel, monthName, dateLabel, periodName } from './util.js';
import {
  state, prefs, member, memberName, namesOf, memberColor, activeMembers, usualShare, leftIn, me, hasAccount, isOwner, groupName, expenses, payments, allEntries, isIncome, currentBalances, currentTransfers,
} from './state.js';
import { dateIn, monthOf, upcoming } from './series.js';
import { LAST_DAY, openIn } from './settle.js';
import { dueCard, settleDayField } from './settlement.js';
import { emptyState } from './ui.js';
import { slices } from './ring.js';
import { unread } from './messages.js';
import { storyHtml } from './story.js';
import { tellFacts, tellOverview, tellStats, findNews, when } from './einstein.js';
import { talk } from './talk.js';

/* ---------- gemeinsame Bausteine ---------- */
export const avatar = (id, size = '') => (member(id)?.photo
  ? `<img class="av ${size}" style="background:${esc(memberColor(id))}" data-photo="${esc(member(id).photo)}" alt="">`
  : letterAvatar(id, size));
const letterAvatar = (id, size) => `<span class="av ${size}" style="background:${esc(memberColor(id))}">${esc((memberName(id)[0] || '?').toUpperCase())}</span>`;
export const signed = (c) => `<span class="${c > 0 ? 'pos' : c < 0 ? 'neg' : 'muted'}">${c > 0 ? '+' : ''}${eur(c)}</span>`;
export const paymentTitle = (p) => (isIncome(p) ? p.title || 'Geldeingang' : `${memberName(p.from)} an ${memberName(p.to)}`);

/** Auswahl als Pille; öffnet auf dem iPhone das gewohnte Auswahlrad. */
export const selectChip = (id, label, value, options) => `
  <label class="chip select ${value ? 'on' : ''}">${esc(label)} ${icon('chevronDown')}
    <select id="${id}" aria-label="${esc(options[0][1])}">${options.map(([v, l]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;

/** Von–bis zum Filtern und Begleichen. */
export const rangeFields = (id, from, to) => `<div class="list"><label class="cell field"><span>Von</span><input type="date" id="${id}From" value="${esc(from)}"></label>
  <label class="cell field"><span>Bis</span><input type="date" id="${id}To" value="${esc(to)}"></label></div>`;

/** Eine Zeile für Ausgabe, Geldübergabe oder Geldeingang. */
export function entryRow(x) {
  return x.type === 'payment' ? paymentRow(x) : expenseRow(x);
}
function expenseRow(e) {
  const m = me();
  const mine = m ? (e.shares?.[m.id] || 0) : 0;
  const photo = (e.photos || [])[0];
  const extras = [
    e.repeat || e.fromRepeat ? icon('repeat') : '', e.notes ? icon('note') : '', (e.photos || []).length ? icon('photo') : '', messageMark(e.id),
  ].join('');
  return `<button class="cell has-icon" data-act="open-expense" data-id="${esc(e.id)}">
    ${photo ? `<img class="thumb" data-photo="${esc(photo)}" alt="">` : cartIcon()}
    <span class="cell-main"><span class="cell-title clamp2">${esc(e.title)}</span><span class="cell-sub">${esc(memberName(e.paidBy))} · ${dateLabel(e.date)} ${extras}</span></span>
    <span class="cell-amount">${eur(e.amount)}${m ? `<small>${mine ? `dein Anteil ${eur(mine)}` : 'nicht beteiligt'}</small>` : ''}</span>${chevron()}</button>`;
}
/** Sprechblase mit Anzahl, blau bei ungelesenen Nachrichten. */
function messageMark(id) {
  const n = state.comments.reduce((sum, c) => sum + (c.expense === id), 0);
  if (!n) return '';
  const fresh = unread().find((t) => t.expense === id)?.list.length;
  return `<span class="mark ${fresh ? 'new' : ''}" aria-label="${fresh ? `${fresh} neue ` : ''}${fresh === 1 || (!fresh && n === 1) ? 'Nachricht' : 'Nachrichten'}">${icon('bubble')}${fresh || n}</span>`;
}
/** Eine Unterhaltung mit ungelesenen Nachrichten: wer, wozu und was zuletzt. */
function messageRow({ expense, list }) {
  const last = list.at(-1);
  return `<button class="cell message" data-act="open-expense" data-id="${esc(expense)}">${avatar(last.by)}
    <span class="cell-main"><span class="cell-title">${esc(memberName(last.by))} zu „${esc(state.expenses.find((e) => e.id === expense)?.title)}“</span><span class="cell-sub">${esc(last.text)}</span></span>
    ${list.length > 1 ? `<span class="count" aria-label="${list.length} neue Nachrichten">${list.length}</span>` : ''}${chevron()}</button>`;
}
function newMessages() {
  const open = unread();
  return open.length ? `<div class="section"><div class="section-head"><h2>Neue Nachrichten</h2></div><div class="list">${open.slice(0, 5).map(messageRow).join('')}</div></div>` : '';
}
function paymentRow(p) {
  const income = isIncome(p);
  return `<button class="cell has-icon" data-act="open-payment" data-id="${esc(p.id)}">
    <span class="icon round" style="background:${income ? '#34c759' : 'var(--tint)'}">${icon(income ? 'inbox' : 'arrows')}</span>
    <span class="cell-main"><span class="cell-title clamp2">${esc(paymentTitle(p))}</span>
      <span class="cell-sub">${income ? `bei ${esc(memberName(p.to))}, gehört ${esc(memberName(p.from))}` : p.settles && p.note ? esc(p.note) : 'Geld übergeben'} · ${dateLabel(p.date)} ${p.repeat || p.fromRepeat ? icon('repeat') : ''}</span></span>
    <span class="cell-amount">${eur(p.amount)}</span>${chevron()}</button>`;
}

const largeTitle = (t) => `<h1 class="large-title">${t}</h1>`;
export const loading = (title) => `${largeTitle(title)}<div class="empty"><span class="spin big"></span>Lade Daten …</div>`;
/** Platzhalter, solange die Daten laden; sonst null. */
export const placeholder = (title) => (!state.loaded.has('members') ? loading(title) : state.household ? null : noGroup(title));
/** Wie auf dem iPhone bei Fotos: Gelöschtes lässt sich eine Weile zurückholen. */
export function deletedGroups() {
  if (!state.deleted.length) return '';
  const left = (until) => { const n = Math.max(1, Math.ceil((Date.parse(until) - Date.now()) / 864e5)); return n === 1 ? 'noch 1 Tag' : `noch ${n} Tage`; };
  return `<div class="section"><div class="section-head"><h2>Zuletzt gelöscht</h2></div><div class="list">
    ${state.deleted.map((g) => `<button class="cell" data-act="restore-group" data-id="${esc(g.id)}"><span class="cell-main"><span class="cell-title">${esc(g.name)}</span><span class="cell-sub">${left(g.delete_after)}</span></span><span class="cell-value tint">Zurückholen</span></button>`).join('')}
  </div><p class="section-foot">Gelöschte Gruppen lassen sich 7 Tage lang zurückholen. Danach sind sie mit allen Einträgen und Fotos weg.</p></div>`;
}
/** Offene Einladungen des Kontos: ein Tipp auf den Knopf genügt. */
export const openInvites = () => state.invites.map((g) => `<div class="section center"><p class="section-foot center" style="margin-bottom:10px">Du bist eingeladen:</p>
    <button class="btn primary wide join" data-act="accept-invite" data-id="${esc(g.id)}">${esc(g.name)} beitreten</button>
    <div class="gate-links"><button data-act="drop-invite" data-id="${esc(g.id)}">Einladung entfernen</button></div></div>`).join('');
/** Angemeldet, aber in keiner Gruppe: Die App bleibt offen und zeigt, wie es weitergeht. */
const noGroup = (title) => `${largeTitle(title)}
  ${einstein(`Hallo ${me()?.name || ''}! ${state.invites.length ? 'Du bist eingeladen. Tippe auf den blauen Knopf, dann bist du dabei.' : 'Du bist gerade in keiner Gruppe. Leg eine an oder öffne den Link, den dir jemand geschickt hat.'}`)}
  ${openInvites()}
  <div class="section"><div class="list">
    <button class="cell action" data-act="create-group">${icon('plusCircle')}<span class="cell-main"><span class="cell-title">Neue Gruppe anlegen</span></span></button>
    <button class="cell action" data-act="open-invite">${icon('inbox')}<span class="cell-main"><span class="cell-title">Einladungslink einfügen</span></span></button>
  </div><p class="section-foot">In einer Gruppe sammelt ihr eure Ausgaben, z. B. als Familie, WG oder Freunde. Dein Konto und dein Profil findest du unter Einstellungen.</p></div>${deletedGroups()}`;

/** Einstein mit Sprechblase; leer, wenn er in den Einstellungen ausgeschaltet ist. */
export const einstein = (text) => (prefs.einstein ? `<div class="einstein" data-act="einstein" data-text="${esc(text)}">
    <button type="button" aria-label="Einstein, antippen für einen Spruch"><img src="icons/icon-192.png" width="92" height="92" alt=""><img src="media/einstein-spricht.png" width="92" height="92" alt=""></button>
    <p>${esc(text)}</p><span class="visually-hidden" role="status"></span></div>` : '');
/** Einstein wurde angetippt: Sprüche, Fakten und zwischendurch wieder der Satz, der hier zuerst stand. */
export function talkToEinstein(el) {
  const [first, ...more] = tellFacts({ expenses: expenses(), today: today(), memberName });
  talk(el, [first, el.dataset.text, ...more].filter(Boolean));
}
export const statsWords = (list, period, at, value) => tellStats({ expenses: list, period, at, today: today(), value });
function overviewWords(transfers, m) {
  const list = (from, other) => transfers.filter((t) => t[from] === m?.id).map((t) => ({ name: memberName(t[other]), amount: t.amount }));
  const month = monthOf(today());
  return tellOverview({
    name: m?.name || '', hour: new Date().getHours(), today: today(), people: activeMembers().length, entries: allEntries(), owe: list('from', 'to'), get: list('to', 'from'),
    stats: expenses().some((e) => monthOf(e.date) === month) ? statsWords(expenses(), 'month', month, (e) => e.amount) : null,
  });
}

/** Teile für den Ring mit Name, Farbe und Zeichen. */
export const personPart = (p) => ({ ...p, name: memberName(p.id), color: memberColor(p.id), badge: avatar(p.id, 's') });

/**
 * Inhalt der Begrüßung: nur was andere eingetragen haben, seit man weg war, und was das am eigenen Stand ändert.
 * @param {{ at: string, seen: object, net?: number } | null} note  Merkzettel vom letzten Besuch
 * @param {boolean} sure  false: Die Daten sind noch vom letzten Mal, weil das Internet langsam ist oder fehlt
 * @returns {{ html: string, story: object, sure: boolean }}
 */
export function welcomeCard(note, sure = true) {
  if (!note) return { html: '<p class="hello-since">Schön, dass du da bist.</p>', story: {}, sure }; // erster Besuch auf diesem Gerät
  const { added, changed, removed } = findNews(allEntries(), note, state.uid);
  const rows = [...added, ...changed];
  const threads = unread();
  const written = threads.reduce((n, t) => n + t.list.length, 0);
  const summary = [added.length ? `${added.length} ${added.length === 1 ? 'neuer Eintrag' : 'neue Einträge'}` : '', changed.length ? `${changed.length} geändert` : '', removed ? `${removed} gelöscht` : '', written ? `${written} ${written === 1 ? 'neue Nachricht' : 'neue Nachrichten'}` : ''].filter(Boolean).join(', ');
  const since = when(new Date(note.at), new Date());
  if (!summary) return { html: `<p class="hello-since">${sure ? `Seit ${since} hat sich nichts geändert.` : navigator.onLine ? 'Ich schaue noch nach, was neu ist …' : 'Kein Internet. Du siehst den Stand vom letzten Mal.'}</p>`, story: {}, sure };

  const spent = added.filter((x) => x.type === 'expense');
  const several = spent.length > 1;
  const shown = several ? 2 : 3;
  const news = [...threads.map(messageRow), ...rows.map(entryRow)];
  const story = {
    news: news.slice(0, shown).join('') + (news.length > shown ? `<a class="cell more" href="${rows.length ? '#eintraege' : '#uebersicht'}"><span class="cell-main link">und ${news.length - shown} weitere</span></a>` : ''),
    who: several ? slices(spent, (e) => e.paidBy).map(personPart) : [],
  };
  return { story, sure, html: `<p class="hello-since">Seit ${since}: ${summary}</p>${storyHtml(story)}${standing(note.net)}` };
}
/** Eigener Stand, wenn er sich seit dem letzten Besuch geändert hat. */
function standing(before) {
  const net = myBalance();
  if (net === null || net === before) return '';
  const words = (c) => (c > 0 ? 'Du bekommst' : c < 0 ? 'Du schuldest' : 'Du bist');
  const amount = (c) => (c ? eur(Math.abs(c)) : 'ausgeglichen');
  const was = before === undefined ? '' : `vorher ${Math.sign(before) === Math.sign(net) || !before ? '' : before > 0 ? 'im Plus: ' : 'im Minus: '}${amount(before)}`;
  return `<div class="list"><div class="cell"><span class="cell-main"><span class="cell-title">${words(net)}${net ? ' jetzt' : ''}</span></span><span class="cell-amount">${amount(net)}${was ? `<small>${was}</small>` : ''}</span></div></div>`;
}
/** Eigener Stand in Cent; null, solange man selbst noch keine Person ist. */
export const myBalance = () => (me() ? currentBalances()[me().id] || 0 : null);

/* ---------- Übersicht ---------- */
export function overview() {
  const wait = placeholder('Übersicht');
  if (wait) return wait;

  const net = currentBalances();
  const m = me();
  const mine = (t) => t.from === m?.id || t.to === m?.id;
  const transfers = [...currentTransfers()].sort((a, b) => mine(b) - mine(a)); // eigene zuerst
  const ym = monthOf(today());
  const thisMonth = expenses().filter((e) => monthOf(e.date) === ym);
  const total = thisMonth.reduce((s, e) => s + e.amount, 0);

  const v = m ? net[m.id] || 0 : 0;
  const hero = m ? `<button class="hero" data-act="statement" data-id="${esc(m.id)}">
      <span class="hero-label">${v > 0 ? 'Du bekommst noch' : v < 0 ? 'Du schuldest noch' : 'Dein Stand'}</span>
      <span class="hero-amount ${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}">${eur(Math.abs(v))}</span>
      <span class="hero-sub">${v ? '' : 'Alles ausgeglichen. '}<span class="link">So setzt sich das zusammen</span></span></button>` : '';

  const max = Math.max(1, ...Object.values(net).map(Math.abs));
  const people = Object.keys(net).filter((id) => member(id) && (!member(id).archived || net[id])).sort((a, b) => net[b] - net[a]);
  const recent = allEntries().slice(0, 5);

  return `${largeTitle('Übersicht')}
    ${einstein(overviewWords(transfers, m))}
    ${hero}
    ${dueCard()}
    ${newMessages()}
    <div class="actions">
      <button class="btn primary" data-act="new-entry">${icon('plus')}Eintrag</button>
      <button class="btn" data-act="quick-scan">${icon('camera')}Bon scannen</button>
    </div>
    <div class="two-col">
      <div class="section">
        <div class="section-head"><h2>Ausgleichen</h2></div>
        <div class="list">${transfers.length ? transfers.map((t) => `
          <button class="cell" data-act="settle" data-from="${esc(t.from)}" data-to="${esc(t.to)}" data-amount="${t.amount}">
            ${avatar(t.from, 's')}<span class="cell-main"><span class="cell-title wrap"><b>${esc(memberName(t.from))}</b> zahlt an <b>${esc(memberName(t.to))}</b></span></span>
            <span class="cell-amount">${eur(t.amount)}</span>${chevron()}</button>`).join('')
          : `<div class="cell"><span class="icon round" style="background:#34c759">${icon('check')}</span><span class="cell-main"><span class="cell-title">Niemand schuldet etwas</span></span></div>`}
          ${expenses().length ? `<button class="cell action" data-act="settle-period">${icon('check')}<span class="cell-main"><span class="cell-title">Monat oder Zeitraum begleichen</span></span></button>` : ''}
        </div>
        ${transfers.length ? '<p class="section-foot">Zeile antippen, um zu erinnern oder nur diese Zahlung einzutragen.</p>' : ''}
      </div>
      <div class="section">
        <div class="section-head"><h2>Kontostand</h2></div>
        <div class="list">${people.map((id) => `
          <button class="cell" data-act="statement" data-id="${esc(id)}">${avatar(id)}<span class="cell-main"><span class="cell-title">${esc(memberName(id))}</span>
            <span class="bal-bar" aria-hidden="true"><i style="width:${(Math.abs(net[id]) / max) * 100}%;background:${net[id] >= 0 ? 'var(--pos)' : 'var(--neg)'}"></i></span></span>
            <span class="cell-amount">${signed(net[id])}</span>${chevron()}</button>`).join('')}
        </div>
        <p class="section-foot">Plus bekommt Geld, Minus schuldet Geld.</p>
      </div>
    </div>
    <div class="section">
      <div class="section-head"><h2>${monthName(ym)}</h2><a class="link" href="#statistik">Statistik</a></div>
      <div class="list">
        <div class="cell"><span class="cell-main"><span class="cell-title">Ausgaben gesamt</span></span><span class="cell-value">${eur(total)}</span></div>
        ${m ? `<div class="cell"><span class="cell-main"><span class="cell-title">Davon dein Anteil</span></span><span class="cell-value">${eur(thisMonth.reduce((s, e) => s + (e.shares?.[m.id] || 0), 0))}</span></div>` : ''}
      </div>
    </div>
    <div class="section">
      <div class="section-head"><h2>Zuletzt</h2><a class="link" href="#eintraege">Alle anzeigen</a></div>
      <div class="list">${recent.length ? recent.map(entryRow).join('') : emptyState('doc', 'Noch keine Einträge', 'Tippe oben auf „Eintrag“.')}</div>
    </div>`;
}

/* ---------- Einträge ---------- */
const KINDS = [['expense', 'Nur Ausgaben'], ['transfer', 'Nur Geldübergaben'], ['income', 'Nur Geldeingänge']];
const kindOf = (x) => (x.type === 'expense' ? 'expense' : isIncome(x) ? 'income' : 'transfer');
export function entriesView(root) {
  const wait = placeholder('Einträge');
  if (wait) { root.innerHTML = wait; root.dataset.built = ''; return; }
  // Gerüst nur einmal bauen, damit das Suchfeld beim Tippen den Fokus behält
  if (root.dataset.built !== '1') {
    root.innerHTML = `${largeTitle('Einträge')}
      <label class="search">${icon('search')}<input type="search" id="q" placeholder="Suchen" aria-label="Einträge durchsuchen" autocomplete="off"></label>
      <div class="chips" id="xFilters"></div>
      <div id="xRange" hidden><div class="section">${rangeFields('x', '', '')}</div></div>
      <div id="xList"></div>`;
    root.dataset.built = '1';
    $('#q', root).value = state.filter.q;
  }
  const f = state.filter;
  const months = [...new Set(allEntries().map((x) => monthOf(x.date)))];
  $('#xFilters', root).innerHTML = [
    f.kind || f.people.length || f.month || f.range || f.group ? `<button class="chip clear" data-act="clear-filter" aria-label="Filter zurücksetzen">${icon('x')}</button>` : '',
    selectChip('fMonth', f.range ? rangeLabel(f) : f.month ? monthLabel(f.month) : 'Zeitraum', f.range ? 'range' : f.month, [['', 'Alle Monate'], ['range', 'Von – bis …'], ...months.map((k) => [k, monthLabel(k)])]),
    selectChip('fKind', KINDS.find(([k]) => k === f.kind)?.[1] || 'Art', f.kind, [['', 'Alle Arten'], ...KINDS]),
    selectChip('fPerson', namesOf(f.people) || 'Person', f.people.join(), [['', 'Alle Personen'], ...(f.people.length > 1 ? [[f.people.join(), namesOf(f.people)]] : []), ...state.members.map((x) => [x.id, x.name])]),
    state.groups.length ? selectChip('fGroup', f.group ? groupName(f.group) : 'Anlass', f.group, [['', 'Alle Anlässe'], ...state.groups.map((g) => [g.id, g.name])]) : '',
  ].join('');
  $('#xRange', root).hidden = !f.range;
  for (const [id, v] of [['xFrom', f.from], ['xTo', f.to]]) { const el = $(`#${id}`, root); if (el.value !== v && document.activeElement !== el) el.value = v; }
  drawEntryList();
}
const rangeLabel = ({ from, to }) => (to ? periodName(from, to) : from ? `ab ${dateLabel(from)}` : 'Von – bis');
export function drawEntryList() {
  const el = $('#xList'); if (!el) return;
  const f = state.filter;
  const q = f.q.trim().toLowerCase();
  const isExp = (x) => x.type === 'expense';
  const matchesPerson = (x) => !f.people.length || f.people.some((id) => [x.paidBy, x.from, x.to].includes(id) || x.shares?.[id] > 0);
  const text = (x) => [x.title, x.notes, x.note, isExp(x) ? '' : paymentTitle(x), memberName(x.paidBy || x.from), ...(x.items || []).map((i) => i.name)].join(' ').toLowerCase();
  const rows = allEntries().filter((x) => (!f.kind || kindOf(x) === f.kind) && matchesPerson(x) && (!f.month || monthOf(x.date) === f.month) && (!f.range || ((!f.from || x.date >= f.from) && (!f.to || x.date <= f.to))) && (!f.group || x.group === f.group) && (!q || text(x).includes(q)));
  const byMonth = new Map();
  for (const r of rows) byMonth.set(monthOf(r.date), [...(byMonth.get(monthOf(r.date)) || []), r]);
  const spentAll = expenses();
  const paidAll = payments();
  const settled = (k) => { // Monat vorbei und nichts mehr offen
    const to = dateIn(k, LAST_DAY);
    return to < today() && activeMembers().length > 1 && !openIn(spentAll, paidAll, { to, simplify: Boolean(state.household?.settings?.simplify) }).transfers.length;
  };
  el.innerHTML = (f.range && rows.length ? rangeSum(rows.filter(isExp)) : '') + (rows.length ? [...byMonth].map(([k, list]) => {
    const spent = list.filter(isExp).reduce((s, r) => s + r.amount, 0);
    return `<div class="section">
      <div class="month-head"><h2>${monthLabel(k)}</h2><span>${!q && settled(k) ? '<b class="pos">beglichen</b> · ' : ''}${spent ? `${eurRound(spent)} ausgegeben` : ''}</span></div>
      <div class="list">${list.map(entryRow).join('')}</div>
    </div>`;
  }).join('')
    : `<div class="section"><div class="list">${q || f.kind || f.people.length || f.month || f.range || f.group ? emptyState('search', 'Nichts gefunden', 'Versuch es mit einem anderen Suchwort oder Filter.') : emptyState('doc', 'Noch keine Einträge', 'Tippe oben rechts auf das Plus.')}</div></div>`);
}
function rangeSum(list) {
  const m = me();
  return `<div class="section"><div class="list"><div class="cell"><span class="cell-main"><span class="cell-title">${list.length === 1 ? '1 Ausgabe' : `${list.length} Ausgaben`}</span>${m ? `<span class="cell-sub">dein Anteil ${eur(list.reduce((s, e) => s + (e.shares?.[m.id] || 0), 0))}</span>` : ''}</span><span class="cell-amount">${eur(list.reduce((s, e) => s + e.amount, 0))}</span></div></div></div>`;
}

/* ---------- Gruppe ---------- */
/** Umschalter oben im neuen Eintrag. */
export const entryKinds = (on) => `<div class="seg kinds" role="group" aria-label="Art des Eintrags">${[['expense', 'Ausgabe'], ['transfer', 'Geldübergabe'], ['income', 'Geldeingang']]
  .map(([k, label]) => `<button type="button" class="${k === on ? 'on' : ''}" aria-pressed="${k === on}" ${k === on ? '' : `data-act="new-${k}"`}>${label}</button>`).join('')}</div>`;
export const navRow = (act, title, value = '', id = '') => `<button class="cell" data-act="${act}" ${id ? `data-id="${esc(id)}"` : ''}><span class="cell-main"><span class="cell-title">${title}</span></span><span class="cell-value">${esc(value)}</span>${chevron()}</button>`;
/** Zeile mit Schalter; `changeSetting` in settings.js sichert ihn. */
export const toggle = (key, title, on, disabled = false) => `<label class="cell"><span class="cell-main"><span class="cell-title wrap">${title}</span></span><input type="checkbox" class="switch" data-setting="${key}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}></label>`;
function usualShares(people) {
  if (people.length < 2) return '';
  return `<div class="section">
      <div class="section-head"><h2>Übliche Anteile</h2></div>
      <div class="list">${people.map((x) => { const n = usualShare(x.id); return `<div class="cell">${avatar(x.id)}<span class="cell-main"><span class="cell-title">${esc(x.name)}</span></span>
        <span class="stepper"><button type="button" data-act="usual-share" data-id="${esc(x.id)}" data-step="-1" ${n < 2 ? 'disabled' : ''} aria-label="Weniger Anteile für ${esc(x.name)}">−</button><span class="share-val">${n}</span><button type="button" data-act="usual-share" data-id="${esc(x.id)}" data-step="1" ${n > 8 ? 'disabled' : ''} aria-label="Mehr Anteile für ${esc(x.name)}">+</button></span></div>`; }).join('')}
      </div>
      <p class="section-foot">So wird jede neue Ausgabe vorausgefüllt, bei allen in der Gruppe. Zahlt jemand für ein Kind mit, stell 2 ein. Bei jeder Ausgabe lässt es sich noch ändern.</p>
    </div>`;
}
const memberNote = (m) => (m.archived ? 'nicht mehr dabei' : !hasAccount(m) ? 'ohne Konto' : m.userId === state.household?.created_by ? 'verwaltet die Gruppe' : '');
export function groupView() {
  const wait = placeholder('Gruppe');
  if (wait) return wait;
  const members = [...state.members].sort((a, b) => (a.archived ? 1 : 0) - (b.archived ? 1 : 0) || (a.order ?? 0) - (b.order ?? 0));
  const series = [...upcoming(state.expenses, monthOf(today())), ...upcoming(state.payments, monthOf(today()))];
  const stale = series.filter((x) => leftIn(x.fields).length).length;
  return `${largeTitle('Gruppe')}
    <div class="section"><div class="list">
      <button class="cell" data-act="switch-group"><span class="cell-main"><span class="cell-title"><b>${esc(state.household?.name || '')}</b></span></span><span class="cell-value">Wechseln</span>${chevron()}</button>
    </div></div>
    <div class="section">
      <div class="section-head"><h2>Mitglieder</h2></div>
      <div class="list">
        ${members.map((x) => `<button class="cell" data-act="member" data-id="${esc(x.id)}">${avatar(x.id)}
          <span class="cell-main"><span class="cell-title">${esc(x.name)}</span>${memberNote(x) ? `<span class="cell-sub">${memberNote(x)}</span>` : ''}</span>
          ${x.userId && x.userId === state.uid ? '<span class="badge tint">Du</span>' : ''}${chevron()}</button>`).join('')}
        <button class="cell action" data-act="share-invite">${icon('share')}<span class="cell-main"><span class="cell-title">Mitglied einladen</span></span></button>
        <button class="cell action" data-act="add-member">${icon('plus')}<span class="cell-main"><span class="cell-title">Person ohne Konto hinzufügen</span></span></button>
      </div>
      <p class="section-foot">„Mitglied einladen“ verschickt einen Link. Wer ihn antippt, erstellt ein Konto und ist dabei. Schick ihn nur Leuten, die alle Einträge sehen dürfen. Ohne Konto geht es z. B. für ein Kind ohne Handy.</p>
    </div>
    ${usualShares(members.filter((x) => !x.archived))}
    <div class="section">
      <div class="list">${toggle('simplify', 'Schulden zusammenfassen', state.household?.settings?.simplify)}</div>
      <p class="section-foot">Aus: Jeder zahlt direkt an die Person, die für ihn ausgelegt hat. An: Die App verrechnet über mehrere Personen, damit weniger Überweisungen nötig sind. Gilt für die ganze Gruppe.</p>
    </div>
    <div class="section">
      <div class="section-head"><h2>Verwalten</h2></div>
      <div class="list">
        ${navRow('series', 'Daueraufträge', series.length || 'keine')}
        ${navRow('groups', 'Anlässe', state.groups.length || 'keine')}
        ${settleDayField()}
        ${navRow('rename-household', 'Name der Gruppe')}
        ${isOwner() ? navRow('renew-link', 'Einladungslink erneuern') : ''}
      </div>
      ${stale ? `<p class="section-foot neg">${stale === 1 ? 'Ein Dauerauftrag rechnet' : `${stale} Daueraufträge rechnen`} noch mit jemandem, der nicht mehr dabei ist. Bitte öffnen und ändern.</p>` : ''}
    </div>
    <div class="section"><div class="list">
      <button class="cell destructive" data-act="leave-group">Gruppe verlassen</button>
      ${isOwner() ? '<button class="cell destructive" data-act="delete-group">Gruppe löschen</button>' : ''}
    </div></div>`;
}
