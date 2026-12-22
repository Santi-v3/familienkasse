/* Einstiegspunkt: Navigation, Aktionen, Start. */
import { $, $$, esc, eur, icon, chevron, today, category, centsToInput, MEMBER_COLORS } from './util.js';
import { state, setPref, onChange, changed, member, memberName, me, allEntries, isIncome, groupName } from './state.js';
import { addMonths } from './series.js';
import { overview, entriesView, drawEntryList, familyView, paymentTitle } from './views.js';
import { statsView, statsMonth } from './stats.js';
import { openEditor, saveEditor, editorDraft, editorIsOpen } from './editor.js';
import { openExpense, editOpenExpense } from './detail.js';
import { openTransfer, saveTransfer } from './transfer.js';
import { openStatement, stepStatement, reopenStatement } from './statement.js';
import { syncRecurring, deleteEntry, endSeries, setUntil, openSeriesList, latestOf } from './recurring.js';
import {
  settingsView, refreshPush, changeSetting, applyTheme, openProfile, setProfilePhoto, removeProfilePhoto, setMyColor, renameMe, changePassword, deleteAccount,
} from './settings.js';
import { send } from './push.js';
import { openSheet, closeSheet, sheetOpen, refreshSheet, toast, promptBox, confirmBox, actionSheet, showPhoto } from './ui.js';
import { save, patch, remove, errorText } from './data.js';
import { openSupport, sendReport, reportCrash } from './support.js';
import { installGuide, installText } from './install.js';
import { init as initBackend } from './backend.js';

const VIEWS = {
  uebersicht: { title: 'Übersicht', render: overview, add: true },
  eintraege: { title: 'Einträge', add: true },
  statistik: { title: 'Statistik', render: statsView },
  familie: { title: 'Familie', render: familyView },
  einstellungen: { title: 'Einstellungen', render: settingsView },
};

/* ---------- Zeichnen ---------- */
function draw() {
  const v = VIEWS[state.view];
  $$('.tab').forEach((t) => { const on = t.dataset.view === state.view; t.classList.toggle('on', on); if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); });
  $$('.view').forEach((s) => s.classList.toggle('on', s.id === `v-${state.view}`));
  $('#navTitle').textContent = v.title;
  $('#navAdd').hidden = !v.add || !state.members.length;
  const root = $(`#v-${state.view}`);
  if (state.view === 'eintraege') entriesView(root);
  else root.innerHTML = v.render();
  refreshSheet();
}
onChange(draw);
onChange(syncRecurring);

function route() {
  const h = location.hash.slice(1);
  state.view = VIEWS[h] ? h : 'uebersicht';
  draw();
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);
addEventListener('scroll', () => $('#nav').classList.toggle('compact', scrollY > 24), { passive: true });

/* ---------- Neuer Eintrag ---------- */
function chooseEntry() {
  const option = (act, color, name, title, text) => `<button class="cell choice" data-act="${act}"><span class="icon" style="background:${color}">${icon(name)}</span>
    <span class="cell-main"><span class="cell-title">${title}</span><span class="cell-sub">${text}</span></span>${chevron()}</button>`;
  openSheet({
    id: 'choose', title: 'Neuer Eintrag', left: 'Abbrechen',
    body: `<div class="section"><div class="list">
      ${option('new-expense', '#ff9500', 'cart', 'Ausgabe', 'Etwas wurde gekauft oder bezahlt')}
      ${option('new-transfer', 'var(--tint)', 'arrows', 'Geldübergabe', 'Jemand gibt jemandem Geld zurück, bar oder überwiesen')}
      ${option('new-income', '#34c759', 'inbox', 'Geldeingang für jemanden', 'z. B. Kindergeld: kommt bei Mama an, gehört aber dir')}
    </div></div>`,
  });
}

/* ---------- Ausgleichen ---------- */
async function settle(el) {
  const { from, to } = el.dataset;
  const amount = Number(el.dataset.amount);
  const choice = await actionSheet(`${memberName(from)} zahlt an ${memberName(to)}`, [
    { label: 'Zahlung eintragen', value: 'pay' },
    { label: me()?.id === from ? 'Nachricht schicken' : `${memberName(from)} erinnern`, value: 'remind' },
  ], eur(amount));
  if (choice === 'pay') openTransfer({ from, to, amount });
  else if (choice === 'remind') {
    const target = member(from)?.userId;
    const pushed = target && target !== state.uid
      && await send('reminders', [{ user_id: target, title: 'Offener Betrag', body: `Du schuldest ${memberName(to)} noch ${eur(amount)}.` }]);
    if (pushed) { toast(`Mitteilung an ${memberName(from)} geschickt`); return; }
    const text = `Hallo ${memberName(from)}, in der Familienkasse sind noch ${eur(amount)} an ${memberName(to)} offen. ${appUrl()}`;
    share({ text }, text, 'Nachricht kopiert, jetzt z. B. in WhatsApp einfügen');
  }
}

/* ---------- Aktionen (data-act="…") ---------- */
const backToStatement = () => (sheetOpen('statement') ? reopenStatement : undefined);
const actions = {
  'new-entry': chooseEntry,
  'new-expense': () => openEditor(),
  'new-transfer': () => openTransfer({ kind: 'transfer' }),
  'new-income': () => openTransfer({ kind: 'income' }),
  'quick-scan': () => $('#quickScan').click(),
  'open-expense': (el) => openExpense(el.dataset.id, backToStatement()),
  'edit-expense': editOpenExpense,
  'editor-save': saveEditor,
  'open-payment': (el) => { const p = state.payments.find((x) => x.id === el.dataset.id); if (p) openTransfer(p); },
  'transfer-save': saveTransfer,
  'delete-entry': (el) => deleteEntry(el.dataset.col, el.dataset.id),
  settle,
  statement: (el) => openStatement(el.dataset.id),
  'statement-step': (el) => stepStatement(Number(el.dataset.id)),
  zoom: (el) => showPhoto(el.src),

  'clear-filter': () => { Object.assign(state.filter, { cat: '', person: '', group: '', month: '' }); changed(); },
  'stats-period': (el) => { state.stats.period = el.dataset.id; changed(); },
  'stats-step': (el) => { state.stats.at = addMonths(statsMonth(), Number(el.dataset.id)); changed(); },
  'stats-month': (el) => { Object.assign(state.stats, { period: 'month', at: el.dataset.id }); changed(); },
  'stats-year': (el) => { Object.assign(state.stats, { period: 'year', at: `${el.dataset.id}-${statsMonth().slice(5)}` }); changed(); },
  'stats-category': (el) => {
    const { period, person, group } = state.stats;
    state.filter = { q: '', cat: el.dataset.id, person, group, month: period === 'month' ? statsMonth() : '' };
    $('#v-eintraege').dataset.built = '';
    location.hash = 'eintraege';
  },

  series: openSeriesList,
  'series-menu': (el) => seriesMenu(el.dataset.col, el.dataset.id),
  'end-series': async (el) => { if ((await endSeries(el.dataset.col, el.dataset.id)) && sheetOpen('edit-transfer')) closeSheet(); },
  profile: openProfile,
  'rename-me': renameMe,
  'remove-photo': removeProfilePhoto,
  'my-color': (el) => setMyColor(el.dataset.id),
  theme: (el) => { setPref('theme', el.dataset.id); applyTheme(); },
  support: openSupport,
  'support-send': sendReport,
  password: changePassword,
  'delete-account': deleteAccount,
  claim: claimMember,
  member: (el) => memberMenu(el.dataset.id),
  'add-member': addMembers,
  groups: openGroups,
  'add-group': addGroup,
  'group-menu': (el) => groupMenu(el.dataset.id),
  'rename-household': renameHousehold,
  install: openInstall,
  'share-invite': shareInvite,
  'share-video': shareVideo,
  export: exportCsv,
  'clear-demo': clearDemo,
  logout: async () => { if (await confirmBox('Abmelden?', 'Deine Daten bleiben gespeichert. Du kannst dich jederzeit wieder anmelden.', 'Abmelden')) state.backend.signOut(); },
};
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.act];
  if (fn) { ev.preventDefault(); fn(el); }
});
document.addEventListener('input', (ev) => {
  if (ev.target.id === 'q') { state.filter.q = ev.target.value; drawEntryList(); }
});
const SELECTS = {
  fCat: ['filter', 'cat'], fPerson: ['filter', 'person'], fMonth: ['filter', 'month'], fGroup: ['filter', 'group'],
  sPerson: ['stats', 'person'], sGroup: ['stats', 'group'],
};
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.dataset.setting) changeSetting(t);
  else if (t.dataset.until) setUntil(t.dataset.col, t.dataset.until, t.value);
  else if (t.id === 'profilePhoto' && t.files[0]) { const f = t.files[0]; t.value = ''; setProfilePhoto(f); }
  else if (SELECTS[t.id]) { const [part, key] = SELECTS[t.id]; state[part][key] = t.value; changed(); }
  else if (t.id === 'quickScan' && t.files[0]) { const f = t.files[0]; t.value = ''; openEditor(null, { scanFile: f }); }
});

/* ---------- Daueraufträge ---------- */
async function seriesMenu(col, id) {
  const latest = latestOf(col, id);
  const choice = await actionSheet('Dauerauftrag', [
    ...(latest ? [{ label: 'Ändern', value: 'edit' }] : []), { label: 'Beenden', value: 'end', danger: true },
  ], latest ? '„Ändern“ öffnet den neuesten Eintrag. Beim Sichern wählst du, ob es ab dann für alle Monate gilt.' : '');
  if (choice === 'edit') { if (col === 'expenses') openEditor(latest); else openTransfer(latest); }
  if (choice === 'end') endSeries(col, id);
}

/* ---------- Familie ---------- */
async function claimMember(el) {
  const id = el.dataset.id;
  const old = me();
  if (old) await patch('members', old.id, { userId: '' });
  if (await patch('members', id, { userId: state.uid })) toast(`Hallo ${memberName(id)}!`);
}
async function addMembers() {
  const input = await promptBox('Mitglied hinzufügen', '', 'Hinzufügen', 'Name, z. B. Oma', 'Mehrere Namen mit Komma trennen.');
  if (!input) return;
  let order = state.members.length;
  for (const name of input.split(',').map((s) => s.trim()).filter(Boolean)) {
    const id = `m-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + order}`;
    await save('members', id, { name: name.slice(0, 40), color: MEMBER_COLORS[order % MEMBER_COLORS.length], order, archived: false, createdAt: new Date().toISOString() });
    order += 1;
  }
}
async function memberMenu(id) {
  const m = member(id); if (!m) return;
  const used = state.expenses.some((e) => e.paidBy === id || e.shares?.[id]) || state.payments.some((p) => p.from === id || p.to === id);
  const mine = m.userId && m.userId === state.uid;
  const options = [{ label: 'Umbenennen', value: 'rename' }];
  if (mine) options.push({ label: 'Nicht mehr „Das bin ich“', value: 'unclaim' });
  else if (!m.userId && state.uid) options.push({ label: 'Das bin ich', value: 'claim' });
  if (m.archived) options.push({ label: 'Wieder aktivieren', value: 'unarchive' });
  else options.push(used ? { label: 'Archivieren', value: 'archive', danger: true } : { label: 'Entfernen', value: 'delete', danger: true });
  const choice = await actionSheet(m.name, options, used && !m.archived ? 'Archivierte Mitglieder tauchen bei neuen Ausgaben nicht mehr auf. Alte Einträge bleiben erhalten.' : '');
  if (choice === 'rename') { const n = await promptBox('Umbenennen', m.name); if (n) await patch('members', id, { name: n.slice(0, 40) }); }
  else if (choice === 'claim') await claimMember({ dataset: { id } });
  else if (choice === 'unclaim') await patch('members', id, { userId: '' });
  else if (choice === 'archive') await patch('members', id, { archived: true });
  else if (choice === 'unarchive') await patch('members', id, { archived: false });
  else if (choice === 'delete' && (await confirmBox(`${m.name} entfernen?`, '', 'Entfernen', true))) await remove('members', id);
}
function openGroups() {
  openSheet({
    id: 'groups', title: 'Gruppen', left: 'Schließen',
    body: () => `<div class="section"><div class="list">
      ${state.groups.map((g) => `<button class="cell" data-act="group-menu" data-id="${esc(g.id)}"><span class="cell-main"><span class="cell-title">${esc(g.name)}</span></span><span class="cell-value">${state.expenses.filter((e) => e.group === g.id && !e.hidden).length}</span>${chevron()}</button>`).join('')}
      <button class="cell action" data-act="add-group">${icon('plusCircle')}<span class="cell-main"><span class="cell-title">Gruppe hinzufügen</span></span></button>
    </div><p class="section-foot">Fasst Ausgaben zusammen, z. B. „Urlaub 2027“. In Einträge und Statistik kannst du danach filtern. Der Kontostand rechnet immer mit allem.</p></div>`,
  });
}
function openInstall() {
  openSheet({
    id: 'install', title: 'Als App installieren', left: 'Schließen',
    body: `<div class="section"><div class="list">${installGuide()}
      <button class="cell action" data-act="share-video">${icon('share')}<span class="cell-main"><span class="cell-title">Anleitung als Video senden</span></span></button></div>
      <p class="section-foot">Auf dem Home-Bildschirm läuft die Familienkasse im Vollbild und man bleibt angemeldet.</p></div>`,
  });
}
async function addGroup() {
  const name = await promptBox('Neue Gruppe', '', 'Anlegen', 'z. B. Urlaub 2026');
  if (name) await save('groups', `g-${Date.now().toString(36)}`, { name: name.slice(0, 40), createdAt: new Date().toISOString() });
}
async function groupMenu(id) {
  const g = state.groups.find((x) => x.id === id); if (!g) return;
  const choice = await actionSheet(g.name, [{ label: 'Umbenennen', value: 'rename' }, { label: 'Gruppe löschen', value: 'delete', danger: true }]);
  if (choice === 'rename') { const n = await promptBox('Gruppe umbenennen', g.name); if (n) await patch('groups', id, { name: n.slice(0, 40) }); }
  if (choice === 'delete') {
    const n = state.expenses.filter((e) => e.group === id).length;
    if (!(await confirmBox('Gruppe löschen?', n ? `Die ${n} Ausgaben bleiben erhalten und gehören danach zu keiner Gruppe.` : '', 'Löschen', true))) return;
    for (const e of state.expenses.filter((x) => x.group === id)) await patch('expenses', e.id, { group: '' });
    for (const p of state.payments.filter((x) => x.group === id)) await patch('payments', p.id, { group: '' });
    await remove('groups', id);
    if (state.filter.group === id) state.filter.group = '';
    if (state.stats.group === id) state.stats.group = '';
  }
}
async function renameHousehold() {
  const n = await promptBox('Name der Familie', state.household?.name || '');
  if (!n) return;
  try { state.household = await state.backend.updateHousehold({ name: n.slice(0, 40) }); changed(); } catch { toast('Umbenennen hat nicht geklappt.'); }
}

/* ---------- Teilen ---------- */
const appUrl = () => location.origin + location.pathname;
async function share(data, fallbackText, doneMsg) {
  if (navigator.share && (!data.files || navigator.canShare?.(data))) {
    try { await navigator.share(data); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(fallbackText); toast(doneMsg); } catch { toast('Teilen ist hier nicht möglich.'); }
}
function shareInvite() {
  const text = `Komm in unsere Familienkasse „${state.household?.name || 'Familie'}“!\n\nSo installierst du die App:\n${installText(appUrl())}\n\nDann „Konto erstellen“ antippen und diesen Einladungscode eingeben: ${state.household?.invite_code || ''}`;
  share({ title: 'Familienkasse', text }, text, 'Einladung kopiert – jetzt z. B. in WhatsApp einfügen.');
}
async function shareVideo() {
  const url = new URL('media/anleitung.mp4', appUrl()).href;
  try {
    const blob = await (await fetch(url)).blob();
    const file = new File([blob], 'Familienkasse-installieren.mp4', { type: 'video/mp4' });
    await share({ files: [file], title: 'So installierst du die Familienkasse' }, url, 'Link zum Video kopiert.');
  } catch { share({ url }, url, 'Link zum Video kopiert.'); }
}
function exportCsv() {
  const q = (v) => { v = String(v ?? ''); return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  const money = (c) => centsToInput(c);
  const rows = [['Datum', 'Art', 'Titel', 'Kategorie', 'Gruppe', 'Betrag', 'Bezahlt von', 'Aufteilung', 'Notizen']];
  for (const x of allEntries()) {
    if (x.type === 'expense') rows.push([x.date, 'Ausgabe', x.title, category(x.cat).name, groupName(x.group), money(x.amount), memberName(x.paidBy), Object.entries(x.shares || {}).map(([k, v]) => `${memberName(k)}: ${money(v)}`).join(', '), x.notes]);
    else rows.push([x.date, isIncome(x) ? 'Geldeingang' : 'Geldübergabe', paymentTitle(x), '', '', money(x.amount), isIncome(x) ? '' : memberName(x.from), isIncome(x) ? `bei ${memberName(x.to)}, gehört ${memberName(x.from)}` : '', x.note]);
  }
  const csv = '\ufeff' + rows.map((r) => r.map(q).join(';')).join('\n');
  const file = new File([csv], `familienkasse-${today()}.csv`, { type: 'text/csv' });
  if (navigator.canShare?.({ files: [file] })) { navigator.share({ files: [file], title: 'Familienkasse' }).catch(() => {}); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(`${rows.length - 1} Einträge exportiert`);
}
async function clearDemo() {
  if (!(await confirmBox('Beispieldaten entfernen?', 'Alle Beispiel-Einträge, -Mitglieder und -Gruppen werden gelöscht. Eure eigenen Einträge bleiben.', 'Entfernen', true))) return;
  for (const col of ['expenses', 'payments']) for (const x of state[col].filter((y) => y.demo)) await remove(col, x.id);
  const used = (id) => state.expenses.some((e) => !e.demo && (e.paidBy === id || e.shares?.[id])) || state.payments.some((p) => !p.demo && (p.from === id || p.to === id));
  for (const m of state.members.filter((x) => x.demo && !used(x.id))) await remove('members', m.id);
  for (const g of state.groups.filter((x) => x.demo && !state.expenses.some((e) => !e.demo && e.group === x.id))) await remove('groups', g.id);
  toast('Beispieldaten entfernt');
}

/* ---------- Entwurf beim Verlassen merken ---------- */
const DRAFT = 'fk-draft';
function keepDraft() { try { const d = editorDraft(); d ? sessionStorage.setItem(DRAFT, JSON.stringify(d)) : sessionStorage.removeItem(DRAFT); } catch { /* egal */ } }
addEventListener('pagehide', keepDraft);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keepDraft(); });
function restoreDraft() {
  let d = null;
  try { d = JSON.parse(sessionStorage.getItem(DRAFT) || 'null'); sessionStorage.removeItem(DRAFT); } catch { /* egal */ }
  if (d && !editorIsOpen()) openEditor(d.id ? state.expenses.find((x) => x.id === d.id) || null : null, { draft: d });
}

/* ---------- Start ---------- */
window.fkAlive = true; // alle Module geladen, siehe Rettungsschirm in index.html
async function start() {
  applyTheme();
  route();
  const backend = await initBackend();
  Object.assign(state, { backend, uid: backend.uid, email: backend.email, household: backend.household });
  document.body.classList.remove('locked');
  backend.onFresh?.(syncRecurring);
  backend.onError?.((e) => { toast(errorText(e)); reportCrash(e); });
  backend.onStatus((text) => { const n = $('#note'); n.hidden = !text; n.textContent = text || ''; });
  let restored = false;
  for (const col of ['members', 'groups', 'expenses', 'payments']) {
    backend.store.collection(col).onSnapshot((snap) => {
      state[col] = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      state.loaded.add(col);
      changed();
      if (!restored && state.loaded.has('members') && state.loaded.has('expenses')) { restored = true; restoreDraft(); }
    });
  }
  changed();
  refreshPush();
}
// Bleibt die App über Nacht offen, beim Zurückkehren Datum und fällige Daueraufträge auffrischen
// und Einstellungen der Familie nachladen (sie laufen nicht über die Live-Daten).
let drawnOn = today();
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !state.backend) return;
  if (today() !== drawnOn) { drawnOn = today(); changed(); }
  refreshPush();
  try { const h = await state.backend.readHousehold(); if (h && JSON.stringify(h) !== JSON.stringify(state.household)) { state.household = h; changed(); } } catch { /* offline */ }
});
start().then(() => window.fkStarted?.(), (e) => { console.error(e); reportCrash(e); window.fkFailed?.(); });

