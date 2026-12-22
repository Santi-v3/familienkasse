/* Einstiegspunkt: Navigation, Aktionen, Start. */
import { $, $$, today, store, category, centsToInput, MEMBER_COLORS } from './util.js';
import { state, onChange, changed, member, memberName, me, expenses, payments, byNewest, groupName } from './state.js';
import { dueRecurrences } from './money.js';
import { overview, expensesView, drawExpenseList, statsView, familyView } from './views.js';
import { openEditor, saveEditor, editorDraft, editorIsOpen } from './editor.js';
import { openExpense, editOpenExpense, deleteExpense, openPayment, savePayment, deletePayment, suggestPayment } from './detail.js';
import { sheetOpen, toast, promptBox, confirmBox, actionSheet, showPhoto } from './ui.js';
import { save, patch, remove } from './data.js';
import { installText } from './install.js';
import { init as initBackend } from './backend.js';

const VIEWS = {
  uebersicht: { title: 'Übersicht', render: overview, add: true },
  ausgaben: { title: 'Ausgaben', render: null, add: true },
  statistik: { title: 'Statistik', render: statsView },
  familie: { title: 'Familie', render: familyView },
};

/* ---------- Zeichnen ---------- */
function draw() {
  const v = VIEWS[state.view];
  $$('.tab').forEach((t) => { const on = t.dataset.view === state.view; t.classList.toggle('on', on); t.setAttribute('aria-current', on ? 'page' : 'false'); });
  $$('.view').forEach((s) => s.classList.toggle('on', s.id === `v-${state.view}`));
  $('#navTitle').textContent = v.title;
  $('#navAdd').hidden = !v.add || !state.backend;
  const root = $(`#v-${state.view}`);
  if (state.view === 'ausgaben') expensesView(root);
  else root.innerHTML = v.render();
  if (sheetOpen('detail')) openExpense($('#sheet').dataset.expense);
}
onChange(draw);

function route() {
  const h = location.hash.slice(1);
  state.view = VIEWS[h] ? h : 'uebersicht';
  draw();
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);
addEventListener('scroll', () => $('#nav').classList.toggle('compact', scrollY > 24), { passive: true });

/* ---------- Aktionen (data-act="…") ---------- */
const actions = {
  'new-expense': () => openEditor(),
  'open-expense': (el) => openExpense(el.dataset.id),
  'edit-expense': editOpenExpense,
  'delete-expense': (el) => deleteExpense(el.dataset.id),
  'editor-save': saveEditor,
  'open-payment': (el) => { const p = state.payments.find((x) => x.id === el.dataset.id); if (p) openPayment(p); },
  'payment-save': savePayment,
  'delete-payment': (el) => deletePayment(el.dataset.id),
  settle: (el) => openPayment({ from: el.dataset.from, to: el.dataset.to, amount: Number(el.dataset.amount) }),
  'new-payment': suggestPayment,
  zoom: (el) => showPhoto(el.src),
  group: (el) => { state.group = el.dataset.id; store.set('fk-group', state.group); changed(); },
  range: (el) => { state.range = el.dataset.id; changed(); },
  'clear-filter': () => { Object.assign(state.filter, { cat: '', person: '', month: '' }); changed(); },
  claim: claimMember,
  member: (el) => memberMenu(el.dataset.id),
  'add-member': addMembers,
  'add-group': addGroup,
  'group-menu': (el) => groupMenu(el.dataset.id),
  'rename-household': renameHousehold,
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
  if (ev.target.id === 'q') { state.filter.q = ev.target.value; drawExpenseList(); }
});
document.addEventListener('change', (ev) => {
  const t = ev.target;
  const filters = { fCat: 'cat', fPerson: 'person', fMonth: 'month' };
  if (filters[t.id]) { state.filter[filters[t.id]] = t.value; changed(); }
  else if (t.id === 'quickScan' && t.files[0]) { const f = t.files[0]; t.value = ''; openEditor(null, { scanFile: f }); }
});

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
    if (state.group === id) { state.group = ''; store.set('fk-group', ''); }
  }
}
async function renameHousehold() {
  const n = await promptBox('Name der Familie', state.household?.name || '');
  if (!n) return;
  try { state.household = await state.backend.renameHousehold(n.slice(0, 40)); changed(); } catch { toast('Umbenennen hat nicht geklappt.'); }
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
  const all = [...expenses().map((e) => ({ ...e, kind: 'e' })), ...payments().map((p) => ({ ...p, kind: 'p' }))].sort(byNewest);
  for (const x of all) {
    if (x.kind === 'e') rows.push([x.date, 'Ausgabe', x.title, category(x.cat).name, groupName(x.group), money(x.amount), memberName(x.paidBy), Object.entries(x.shares || {}).map(([k, v]) => `${memberName(k)}: ${money(v)}`).join(', '), x.notes]);
    else rows.push([x.date, 'Ausgleich', `${memberName(x.from)} an ${memberName(x.to)}`, '', groupName(x.group), money(x.amount), memberName(x.from), '', x.note]);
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

/* ---------- Daueraufträge nachtragen ---------- */
let recurring = false;
async function syncRecurring() {
  if (recurring || !state.loaded.has('expenses')) return;
  recurring = true;
  try {
    for (const { id, doc } of dueRecurrences(state.expenses, today())) await save('expenses', id, doc);
  } finally { recurring = false; }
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
async function start() {
  route();
  const backend = await initBackend();
  Object.assign(state, { backend, uid: backend.uid, email: backend.email, household: backend.household });
  document.body.classList.remove('locked');
  backend.onStatus((text) => { const n = $('#note'); n.hidden = !text; n.textContent = text || ''; });
  let restored = false;
  for (const col of ['members', 'groups', 'expenses', 'payments']) {
    backend.store.collection(col).onSnapshot((snap) => {
      state[col] = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      if (!snap.metadata.fromCache) state.loaded.add(col);
      changed();
      if (col === 'expenses') syncRecurring();
      if (!restored && state.loaded.has('members') && state.loaded.has('expenses')) { restored = true; restoreDraft(); }
    });
  }
  changed();
}
start().catch((e) => { console.error(e); const n = $('#note'); n.hidden = false; n.textContent = 'Die App konnte nicht starten: ' + (e?.message || e); });

