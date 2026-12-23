/* Einstiegspunkt: Navigation, Aktionen, Start. */
import { $, $$, esc, eur, icon, chevron, today, category, centsToInput, uid as newUid, store, MEMBER_COLORS } from './util.js';
import { state, prefs, setPref, onChange, changed, member, memberName, me, usualShare, hasAccount, isOwner, allEntries, currentBalances, currentTransfers, isIncome, groupName } from './state.js';
import { addMonths, monthOf } from './series.js';
import { deletedGroups, openInvites, overview, entriesView, drawEntryList, groupView, paymentTitle, talkToEinstein, welcomeCard, myBalance } from './views.js';
import { reset, settle as springBack, slideBack, slideOut, swipe } from './swipe.js';
import { statsView, statsMonth, statsDrawn, statsPeople, toggleStatsPerson } from './stats.js';
import { openEditor, saveEditor, editorDraft, editorIsOpen } from './editor.js';
import { openExpense, editOpenExpense } from './detail.js';
import { openTransfer, saveTransfer } from './transfer.js';
import { openStatement, stepStatement, reopenStatement } from './statement.js';
import { syncRecurring, deleteEntry, endSeries, setUntil, openSeriesList, latestOf, seriesWith } from './recurring.js';
import {
  settingsView, refreshPush, changeSetting, applyTheme, sendTest, openProfile, setProfilePhoto, removeProfilePhoto, setMyColor, renameMe, changePassword, deleteAccount,
} from './settings.js';
import { canPush, send, disablePush, syncPushPrefs } from './push.js';
import { openSheet, closeSheet, sheetOpen, refreshSheet, toast, share, promptBox, confirmBox, actionSheet, showPhoto } from './ui.js';
import { save, patch, remove, saveSettings, errorText } from './data.js';
import { openSettlement, setSettlement, togglePayment, settleNow, shareSettlement, showSettledEntries, askSettleDay } from './settlement.js';
import { openAdmin, refreshAdmin, sendResetLink } from './admin.js';
import { openSupport, sendReport, reportCrash } from './support.js';
import { installGuide } from './install.js';
import { greet, greeted, rememberName } from './greeting.js';
import { remember } from './einstein.js';
import { canChat, openChat } from './chat.js';
import { init as initBackend } from './backend.js';
import { friendly } from './gate.js';
import { withTimeout } from './store.js';

const VIEWS = {
  uebersicht: { title: 'Übersicht', render: overview, add: true },
  eintraege: { title: 'Einträge', add: true },
  statistik: { title: 'Statistik', render: statsView },
  familie: { title: 'Gruppe', render: groupView },
  einstellungen: { title: 'Einstellungen', render: settingsView },
};

/* ---------- Zeichnen ---------- */
let drawn = ''; // Ansicht, die beim letzten Mal gezeichnet wurde
function draw() {
  const v = VIEWS[state.view];
  $$('.tab').forEach((t) => { const on = t.dataset.view === state.view; t.classList.toggle('on', on); if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); });
  $$('.view').forEach((s) => s.classList.toggle('on', s.id === `v-${state.view}`));
  $('#navTitle').textContent = v.title;
  $('#navChat').hidden = !prefs.einstein || !state.backend;
  $('#navAdd').hidden = !v.add || !state.household || !state.members.length;
  const root = $(`#v-${state.view}`);
  if (state.view === 'eintraege') entriesView(root);
  else root.innerHTML = v.render();
  if (state.view === 'statistik') statsDrawn(root, drawn !== 'statistik');
  drawn = state.loaded.has('members') ? state.view : '';
  refreshSheet();
}
onChange(draw);
onChange(syncRecurring);
onChange(() => rememberName(me()?.name));
onChange(checkMembership);

/* Wie viele Schritte man in der App schon gegangen ist: So weit geht Wischen nach rechts zurück */
let depth = history.state?.depth ?? -1;
let swipedBack = false;
/* Von oben nach unten ziehen: Einstein schaut herein, beim Loslassen öffnet sich der Chat */
const peek = $('#peek');
const pull = { reach: 110, down: () => { springBack(peek); openChat(); } };
swipe($('#nav'), { ...pull, moving: () => peek, ready: canChat });
swipe($('.page'), {
  ...pull,
  ready: (dir) => (dir === 'down' ? scrollY <= 0 && canChat() : depth > 0), moving: (dir) => (dir === 'down' ? peek : $(`#v-${state.view}`)),
  right: async () => { await slideOut($(`#v-${state.view}`), 'right'); swipedBack = true; history.back(); },
});
function route() {
  if (state.backend && location.hash.startsWith('#einladung=')) { location.reload(); return; } // Link bei offener App angetippt
  const h = location.hash.slice(1);
  state.view = VIEWS[h] ? h : 'uebersicht';
  if (history.state?.depth === undefined) history.replaceState({ depth: depth + 1 }, '');
  depth = history.state.depth;
  $$('.view').forEach(reset);
  if (swipedBack) { swipedBack = false; slideBack($(`#v-${state.view}`)); }
  draw();
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);
addEventListener('scroll', () => $('#nav').classList.toggle('compact', scrollY > 24), { passive: true });

/* ---------- Abmelden ---------- */
/** Wartet noch etwas auf Internet, erst nachreichen. Geht das nicht, nachfragen. */
async function allSaved(consequence, label) {
  const { store: data } = state.backend;
  if (data.pendingCount) await data.load();
  const n = data.pendingCount;
  return !n || confirmBox('Noch nicht alles gesichert', `${n === 1 ? 'Eine Änderung wartet' : `${n} Änderungen warten`} auf Internet. ${consequence}`, label, true);
}
async function logout() {
  if (!(await confirmBox('Abmelden?', 'Deine Daten bleiben gespeichert. Du kannst dich jederzeit wieder anmelden.', 'Abmelden'))) return;
  if (!(await allSaved('Beim Abmelden geht das verloren.', 'Abmelden'))) return;
  await withTimeout(disablePush(), 4000).catch(() => {}); // sonst kämen Mitteilungen für dieses Konto weiter auf dieses Gerät
  state.backend.signOut();
}

/* ---------- Ausgleichen ---------- */
async function settle(el) {
  const { from, to } = el.dataset;
  const amount = Number(el.dataset.amount);
  const choice = await actionSheet(`${memberName(from)} zahlt an ${memberName(to)}`, [
    { label: 'Zahlung eintragen', value: 'pay' },
    { label: 'Wie kommt das zustande?', value: 'why' },
    { label: me()?.id === from ? 'Nachricht schicken' : `${memberName(from)} erinnern`, value: 'remind' },
  ], eur(amount));
  if (choice === 'pay') openTransfer({ from, to, amount: currentTransfers().find((t) => t.from === from && t.to === to)?.amount || amount }); // inzwischen kann jemand etwas eingetragen haben
  else if (choice === 'why') openStatement(me()?.id === to ? to : from);
  else if (choice === 'remind') {
    const target = member(from)?.userId;
    const pushed = target && target !== state.uid
      && await send('reminders', [{ user_id: target, title: 'Einstein erinnert dich', body: `Du schuldest ${memberName(to)} noch ${eur(amount)}.` }]);
    if (pushed) { toast(`Mitteilung an ${memberName(from)} geschickt`); return; }
    const text = `Hallo ${memberName(from)}, in der Familienkasse sind noch ${eur(amount)} an ${memberName(to)} offen. ${appUrl()}`;
    share({ text }, text, 'Nachricht kopiert, jetzt z. B. in WhatsApp einfügen');
  }
}

/** Beim Umschalten zwischen Ausgabe, Geldübergabe und Geldeingang bleibt der getippte Betrag stehen. */
function keepAmount(open) {
  const typed = $('#eAmount, #pAmount')?.value;
  open();
  const field = $('#eAmount, #pAmount');
  if (typed && field && !field.value) { field.value = typed; field.dispatchEvent(new Event('input', { bubbles: true })); }
}

/* ---------- Aktionen (data-act="…") ---------- */
const backToStatement = () => (sheetOpen('statement') ? reopenStatement : undefined);
const actions = {
  'new-entry': () => openEditor(),
  'new-expense': () => keepAmount(() => openEditor()),
  'new-transfer': () => keepAmount(() => openTransfer({ kind: 'transfer' })),
  'new-income': () => keepAmount(() => openTransfer({ kind: 'income' })),
  'quick-scan': () => $('#quickScan').click(),
  'open-expense': (el) => openExpense(el.dataset.id, backToStatement()),
  'edit-expense': editOpenExpense,
  'editor-save': saveEditor,
  'open-payment': (el) => { const p = state.payments.find((x) => x.id === el.dataset.id); if (p) openTransfer(p); },
  'transfer-save': saveTransfer,
  'delete-entry': (el) => deleteEntry(el.dataset.col, el.dataset.id),
  settle,
  'settle-period': (el) => openSettlement(el.dataset.id),
  'settle-mode': (el) => setSettlement({ mode: el.dataset.id }),
  'settle-pick': (el) => togglePayment(el.dataset.id),
  'settle-now': settleNow,
  'settle-share': shareSettlement,
  'settle-day': askSettleDay,
  'push-test': sendTest,
  'settle-entries': showSettledEntries,
  statement: (el) => openStatement(el.dataset.id),
  'statement-step': (el) => stepStatement(Number(el.dataset.id)),
  zoom: (el) => showPhoto(el.src),

  einstein: talkToEinstein,
  chat: openChat,
  'clear-filter': () => { Object.assign(state.filter, { cat: '', people: [], group: '', month: '', range: false, from: '', to: '' }); changed(); },
  'stats-period': (el) => { state.stats.period = el.dataset.id; if (el.dataset.id === 'range') startRange(state.stats); changed(); },
  'stats-person': (el) => { toggleStatsPerson(el.dataset.id); changed(); },
  'stats-by': (el) => { state.stats.by = el.dataset.id; changed(); },
  'stats-step': (el) => { state.stats.at = addMonths(statsMonth(), Number(el.dataset.id)); changed(); },
  'stats-month': (el) => { Object.assign(state.stats, { period: 'month', at: el.dataset.id }); changed(); },
  'stats-year': (el) => { Object.assign(state.stats, { period: 'year', at: `${el.dataset.id}-${statsMonth().slice(5)}` }); changed(); },
  'stats-category': (el) => {
    const { period, group, from, to } = state.stats;
    state.filter = { q: '', cat: el.dataset.id, people: statsPeople(), group, month: period === 'month' ? statsMonth() : '', range: period === 'range', from, to };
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
  admin: openAdmin,
  'admin-refresh': refreshAdmin,
  'admin-reset': sendResetLink,
  'support-send': sendReport,
  password: changePassword,
  'delete-account': deleteAccount,
  member: (el) => memberMenu(el.dataset.id),
  'usual-share': (el) => changeUsualShare(el.dataset.id, Number(el.dataset.step)),
  'add-member': addPerson,
  'switch-group': switchGroup,
  'open-group': async (el) => { if (el.dataset.id === state.household.id) closeSheet(); else if (await allSaved('Das wird nachgereicht, sobald du diese Gruppe mit Internet wieder öffnest.', 'Wechseln')) state.backend.group.open(el.dataset.id); },
  'create-group': createGroup,
  'open-invite': openInvite,
  'accept-invite': acceptInvite,
  'drop-invite': dropInvite,
  'restore-group': restoreGroup,
  'leave-group': leaveGroup,
  'delete-group': deleteGroup,
  'renew-link': renewLink,
  groups: openOccasions,
  'add-group': addOccasion,
  'group-menu': (el) => occasionMenu(el.dataset.id),
  'rename-household': renameHousehold,
  install: openInstall,
  'share-invite': shareInvite,
  'share-video': shareVideo,
  export: exportCsv,
  logout,
};
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.act];
  if (fn) { ev.preventDefault(); fn(el); }
});
// Tastatur oder Finger? Davon hängt ab, ob der blaue Rand erscheint
document.addEventListener('keydown', (ev) => { if (ev.key === 'Tab') document.documentElement.classList.add('keys'); });
document.addEventListener('pointerdown', () => document.documentElement.classList.remove('keys'));
document.addEventListener('input', (ev) => {
  if (ev.target.id === 'q') { state.filter.q = ev.target.value; drawEntryList(); }
});
const SELECTS = {
  fCat: ['filter', 'cat'], fGroup: ['filter', 'group'],
  sGroup: ['stats', 'group'],
};
/** Von–bis: beim ersten Mal der laufende Monat bis heute. */
const startRange = (o) => { if (!o.from && !o.to) Object.assign(o, { from: `${monthOf(today())}-01`, to: today() }); };
const RANGES = {
  xFrom: (v) => { state.filter.from = v; }, xTo: (v) => { state.filter.to = v; },
  sFrom: (v) => { state.stats.from = v; }, sTo: (v) => { state.stats.to = v; },
  bFrom: (v) => setSettlement({ from: v }), bTo: (v) => setSettlement({ to: v }),
};
/** Erst neu zeichnen, wenn das Datum fertig gewählt ist: Sonst schließt sich das Auswahlrad nach jedem Dreh. */
function pickDate(t) {
  const set = () => { RANGES[t.id](t.value); changed(); };
  if (document.activeElement === t) t.onblur = set; else set();
}
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (RANGES[t.id]) { pickDate(t); return; }
  if (t.dataset.setting) changeSetting(t);
  else if (t.dataset.until) setUntil(t.dataset.col, t.dataset.until, t.value);
  else if (t.id === 'profilePhoto' && t.files[0]) { const f = t.files[0]; t.value = ''; setProfilePhoto(f); }
  else if (t.id === 'fMonth') { const range = t.value === 'range'; Object.assign(state.filter, { range, month: range ? '' : t.value }); if (range) startRange(state.filter); changed(); }
  else if (t.id === 'fPerson') { state.filter.people = t.value ? [t.value] : []; changed(); }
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

/* ---------- Gruppe ---------- */
/** Für Menschen ohne eigenes Handy, z. B. kleine Kinder. Wer ein Konto hat, kommt über den Einladungslink dazu. */
async function addPerson() {
  const name = await promptBox('Person ohne Konto', '', 'Hinzufügen', 'Name, z. B. Emil', 'Zum Beispiel ein Kind ohne Handy. Alle anderen lädst du über den Link ein. Bekommt die Person später ein Konto, kann sie ihren Platz beim Beitreten übernehmen.');
  if (!name) return;
  const order = state.members.length;
  await save('members', `m-${newUid()}`, { name: name.slice(0, 40), color: MEMBER_COLORS[order % MEMBER_COLORS.length], order, archived: false, createdAt: new Date().toISOString() });
}
/** Übliche Anteile gelten für die ganze Gruppe. Sofort sichtbar, gesichert wird, sobald man kurz nicht mehr tippt. */
let shareTimer = 0;
function changeUsualShare(id, step) {
  const weights = { ...state.household.settings?.weights, [id]: Math.max(1, Math.min(9, usualShare(id) + step)) };
  state.household = { ...state.household, settings: { ...state.household.settings, weights } };
  changed();
  clearTimeout(shareTimer);
  shareTimer = setTimeout(async () => {
    if (await saveSettings({ weights })) { toast('Gilt ab jetzt für neue Ausgaben, bei allen'); return; }
    const h = await state.backend.readHousehold().catch(() => null);
    if (h) { state.household = h; changed(); }
  }, 900);
}
async function memberMenu(id) {
  const m = member(id); if (!m) return;
  if (m.userId && m.userId === state.uid) { openProfile(); return; }
  const inside = (x) => x.paidBy === id || x.from === id || x.to === id || Boolean(x.shares?.[id]);
  const used = [...state.expenses, ...state.payments].some((x) => inside(x) || x.versions?.some((v) => inside(v.fields)));
  const options = [{ label: 'Abrechnung ansehen', value: 'statement' }];
  if (hasAccount(m)) { if (isOwner()) options.push({ label: 'Aus der Gruppe entfernen', value: 'kick', danger: true }); }
  else {
    options.push({ label: 'Umbenennen', value: 'rename' });
    if (m.archived) options.push({ label: 'Wieder aktivieren', value: 'unarchive' });
    else options.push(used ? { label: 'Nicht mehr dabei', value: 'archive', danger: true } : { label: 'Entfernen', value: 'delete', danger: true });
  }
  const choice = await actionSheet(m.name, options, !hasAccount(m) && used && !m.archived ? '„Nicht mehr dabei“: taucht bei neuen Ausgaben nicht mehr auf, alte Einträge bleiben erhalten.' : '');
  if (choice === 'statement') openStatement(id);
  else if (choice === 'rename') { const n = await promptBox('Umbenennen', m.name); if (n) await patch('members', id, { name: n.slice(0, 40) }); }
  else if (choice === 'archive') { if (!seriesNote(id) || await confirmBox(`${m.name} ist nicht mehr dabei?`, seriesNote(id), 'Weiter')) await patch('members', id, { archived: true }); }
  else if (choice === 'unarchive') await patch('members', id, { archived: false });
  else if (choice === 'delete' && (await confirmBox(`${m.name} entfernen?`, '', 'Entfernen', true))) await remove('members', id);
  else if (choice === 'kick' && (await confirmBox(`${m.name} entfernen?`, `${openAmount(id)}${m.name} sieht die Gruppe danach nicht mehr, und der bisherige Einladungslink gilt nicht mehr. Alte Einträge bleiben erhalten. ${seriesNote(id)}`, 'Entfernen', true))) {
    if (!(await inGroup('leave', m.userId))) return;
    const code = await inGroup('renewLink'); // sonst käme man mit dem alten Link gleich wieder hinein
    if (code) state.household = { ...state.household, invite_code: code };
    state.backend.store.load?.();
    toast(`${m.name} ist nicht mehr dabei`);
  }
}
/** Hinweis, wenn laufende Daueraufträge weiter mit der Person rechnen würden. */
const seriesNote = (id) => { const n = seriesWith(id); return n ? `${n === 1 ? 'Ein Dauerauftrag rechnet' : `${n} Daueraufträge rechnen`} noch mit ${memberName(id)}. Ändere ${n === 1 ? 'ihn' : 'sie'} danach im Tab Gruppe.` : ''; };
const openAmount = (id) => { const c = currentBalances()[id] || 0; return c ? `Es sind noch ${eur(Math.abs(c))} offen. ` : ''; };

/** Verschwindet die eigene Person, wurde die Gruppe gelöscht oder man wurde entfernt: sofort nachsehen statt leer dazustehen. */
let checkedAt = 0;
function checkMembership() {
  if (!state.household || !state.loaded.has('members') || me() || Date.now() - checkedAt < 5000) return;
  checkedAt = Date.now();
  state.backend.readHousehold().catch(() => {}); // offline: beim nächsten Mal
}

/** Ruft eine Gruppen-Funktion auf; meldet Fehler verständlich. @returns {Promise<any>} false bei Fehler */
async function inGroup(action, ...args) {
  try { return (await state.backend.group[action](...args)) ?? true; } catch (e) { console.error(e); toast(friendly(e)); return false; }
}
function switchGroup() {
  openSheet({
    id: 'switch', title: 'Gruppen', left: 'Schließen',
    body: () => `<div class="section"><div class="list">
      ${state.backend.groups.map((g) => `<button class="cell" data-act="open-group" data-id="${esc(g.id)}"><span class="cell-main"><span class="cell-title">${esc(g.id === state.household.id ? state.household.name : g.name)}</span></span>${g.id === state.household.id ? `<span class="current">${icon('check')}</span>` : chevron()}</button>`).join('')}
      <button class="cell action" data-act="create-group">${icon('plusCircle')}<span class="cell-main"><span class="cell-title">Neue Gruppe</span></span></button>
      <button class="cell action" data-act="open-invite">${icon('inbox')}<span class="cell-main"><span class="cell-title">Einladungslink einfügen</span></span></button>
    </div><p class="section-foot">Jede Gruppe hat eigene Mitglieder, Einträge und Kontostände, z. B. Familie, WG oder Freunde.</p></div>${openInvites()}${deletedGroups()}`,
  });
  loadOffers();
}
/** Einladungen und gelöschte Gruppen nachladen. Offline fehlen nur die Listen. */
function loadOffers() {
  state.backend.group.invites().then((list) => { state.invites = list; changed(); refreshSheet(); }, () => {});
  state.backend.group.deleted().then((list) => { state.deleted = list; changed(); refreshSheet(); }, () => {});
}
async function restoreGroup(el) {
  const g = state.deleted.find((x) => x.id === el.dataset.id);
  if (g && await confirmBox(`„${g.name}“ zurückholen?`, 'Alle Mitglieder sehen die Gruppe dann wieder, mit allen Einträgen und Fotos.', 'Zurückholen')) await inGroup('restore', g.id);
}
async function createGroup() {
  const name = await promptBox('Neue Gruppe', '', 'Anlegen', 'z. B. WG oder Freunde');
  if (name) await inGroup('create', name.slice(0, 60));
}
async function openInvite() {
  const text = await promptBox('Einladungslink einfügen', '', 'Öffnen', 'https://…', 'Kopiere den Link aus der Nachricht und füge ihn hier ein.');
  if (text && (await inGroup('join', text)) === false) toast('Das ist kein Einladungslink.');
}
function acceptInvite(el) {
  const g = state.invites.find((x) => x.id === el.dataset.id);
  if (g) { el.disabled = true; state.backend.group.accept(g.code); }
}
async function dropInvite(el) {
  const g = state.invites.find((x) => x.id === el.dataset.id);
  if (!g || !(await confirmBox('Einladung entfernen?', `Um „${g.name}“ später doch beizutreten, brauchst du den Link noch einmal.`, 'Entfernen', true))) return;
  if (await inGroup('dropInvite', g.id) === false) return;
  state.invites = state.invites.filter((x) => x !== g); changed(); refreshSheet();
}
async function leaveGroup() {
  const others = state.members.filter((m) => hasAccount(m) && m.userId !== state.uid).length;
  const text = others ? `${openAmount(me()?.id)}Du siehst die Gruppe danach nicht mehr. Deine Einträge bleiben für die anderen erhalten.${isOwner() ? ' Die Gruppe verwaltet dann jemand anderes.' : ''}` : 'Außer dir hat hier niemand ein Konto. Die Gruppe wird darum gelöscht. Du kannst sie 7 Tage lang zurückholen.';
  if (await confirmBox('Gruppe verlassen?', text, 'Verlassen', true)) await inGroup('leave');
}
async function deleteGroup() {
  const n = allEntries().length;
  const others = state.members.filter((m) => hasAccount(m) && m.userId !== state.uid).length;
  const text = `${n ? `${n === 1 ? 'Der Eintrag wird' : `Alle ${n} Einträge und ihre Fotos werden`} gelöscht${others ? `, auch für ${others === 1 ? 'das andere Mitglied' : `die ${others} anderen Mitglieder`}` : ''}. ` : ''}Du kannst die Gruppe 7 Tage lang zurückholen. Danach ist sie endgültig weg. Dein Konto und dein Profil bleiben.`;
  if (await confirmBox(`„${state.household.name}“ löschen?`, text, 'Löschen', true)) await inGroup('delete');
}
async function renewLink() {
  if (!(await confirmBox('Einladungslink erneuern?', 'Der bisherige Link gilt dann nicht mehr. Wer schon dabei ist, bleibt dabei.', 'Erneuern'))) return;
  const code = await inGroup('renewLink');
  if (code) { state.household = { ...state.household, invite_code: code }; toast('Neuer Link ist aktiv'); }
}

/* ---------- Anlässe (heißen in der Datenbank groups) ---------- */
function openOccasions() {
  openSheet({
    id: 'groups', title: 'Anlässe', left: 'Schließen',
    body: () => `<div class="section"><div class="list">
      ${state.groups.map((g) => `<button class="cell" data-act="group-menu" data-id="${esc(g.id)}"><span class="cell-main"><span class="cell-title">${esc(g.name)}</span></span><span class="cell-value">${state.expenses.filter((e) => e.group === g.id && !e.hidden).length}</span>${chevron()}</button>`).join('')}
      <button class="cell action" data-act="add-group">${icon('plusCircle')}<span class="cell-main"><span class="cell-title">Anlass hinzufügen</span></span></button>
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
async function addOccasion() {
  const name = await promptBox('Neuer Anlass', '', 'Anlegen', 'z. B. Urlaub 2027');
  if (name) await save('groups', `g-${Date.now().toString(36)}`, { name: name.slice(0, 40), createdAt: new Date().toISOString() });
}
async function occasionMenu(id) {
  const g = state.groups.find((x) => x.id === id); if (!g) return;
  const choice = await actionSheet(g.name, [{ label: 'Kosten ansehen', value: 'costs' }, { label: 'Umbenennen', value: 'rename' }, { label: 'Anlass löschen', value: 'delete', danger: true }]);
  if (choice === 'costs') { Object.assign(state.stats, { group: id, period: 'all', people: [] }); closeSheet(); location.hash = 'statistik'; changed(); }
  if (choice === 'rename') { const n = await promptBox('Anlass umbenennen', g.name); if (n) await patch('groups', id, { name: n.slice(0, 40) }); }
  if (choice === 'delete') {
    const n = state.expenses.filter((e) => e.group === id).length;
    if (!(await confirmBox('Anlass löschen?', n ? `Die ${n} Ausgaben bleiben erhalten und gehören danach zu keinem Anlass.` : '', 'Löschen', true))) return;
    for (const e of state.expenses.filter((x) => x.group === id)) await patch('expenses', e.id, { group: '' });
    for (const p of state.payments.filter((x) => x.group === id)) await patch('payments', p.id, { group: '' });
    await remove('groups', id);
    if (state.filter.group === id) state.filter.group = '';
    if (state.stats.group === id) state.stats.group = '';
  }
}
async function renameHousehold() {
  const n = await promptBox('Name der Gruppe', state.household?.name || '');
  if (!n) return;
  try { state.household = await state.backend.updateHousehold({ name: n.slice(0, 40) }); changed(); } catch { toast('Umbenennen hat nicht geklappt.'); }
}

/* ---------- Teilen ---------- */
const appUrl = () => location.origin + location.pathname;
function shareInvite() {
  const text = `Komm in unsere Gruppe „${state.household.name}“ in der Familienkasse. Tippe auf den Link und erstelle dein Konto, dann bist du dabei:\n${state.backend.inviteLink(state.household)}`;
  share({ text }, text, 'Einladung kopiert, jetzt z. B. in WhatsApp einfügen');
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
  const rows = [['Datum', 'Art', 'Titel', 'Kategorie', 'Anlass', 'Betrag', 'Bezahlt von', 'Aufteilung', 'Notizen']];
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

/* ---------- Entwurf beim Verlassen merken ---------- */
const DRAFT = 'fk-draft';
function keepDraft() { try { const d = editorDraft(); d ? sessionStorage.setItem(DRAFT, JSON.stringify({ ...d, household: state.household?.id })) : sessionStorage.removeItem(DRAFT); } catch { /* egal */ } }
addEventListener('pagehide', keepDraft);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keepDraft(); });
function restoreDraft() {
  let d = null;
  try { d = JSON.parse(sessionStorage.getItem(DRAFT) || 'null'); sessionStorage.removeItem(DRAFT); } catch { /* egal */ }
  if (d && d.household === state.household.id && !editorIsOpen()) openEditor(d.id ? state.expenses.find((x) => x.id === d.id) || null : null, { draft: d });
}

/* ---------- Start ---------- */
/* Merkzettel, was man schon kennt: beim Verlassen schreiben, bei der Begrüßung vergleichen */
const noteKey = () => `fk-gesehen-${state.household?.id || ''}`;
const complete = () => Boolean(state.backend) && state.loaded.size === 4;
function keepNote() { if (complete() && state.household && greeted()) store.set(noteKey(), JSON.stringify(remember(allEntries(), new Date(), myBalance() ?? undefined))); }
addEventListener('pagehide', () => { if (document.visibilityState === 'visible') keepNote(); }); // im Hintergrund Angekommenes hat noch niemand gesehen
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keepNote(); });
greet((final) => { const sure = complete() && state.backend.store.isFresh(); return sure || (final && complete()) ? welcomeCard(JSON.parse(store.get(noteKey()) || 'null'), sure) : null; });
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
      if (!restored && state.loaded.has('members') && state.loaded.has('expenses')) { restored = true; if (state.household) restoreDraft(); }
    });
  }
  changed();
  if (backend.notice) toast(`${backend.notice}${state.household ? ` Du siehst jetzt „${state.household.name}“.` : ''}`);
  if (!state.household) loadOffers();
  refreshPush();
  if (canPush() && Notification.permission === 'granted') syncPushPrefs().catch(() => {}); // Gerät dem angemeldeten Konto zuordnen
  backend.admin?.check().then((yes) => { state.isAdmin = yes === true; changed(); }, () => {}); // offline: kein Dashboard
}
// Bleibt die App über Nacht offen, beim Zurückkehren Datum und fällige Daueraufträge auffrischen
// und Einstellungen der Gruppe nachladen (sie laufen nicht über die Live-Daten).
let drawnOn = today();
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !state.backend) return;
  if (today() !== drawnOn) { drawnOn = today(); changed(); }
  refreshPush();
  if (!state.household) loadOffers();
  try { const h = await state.backend.readHousehold(); if (h && JSON.stringify(h) !== JSON.stringify(state.household)) { state.household = h; changed(); } } catch { /* offline */ }
});
start().then(() => window.fkStarted?.(), (e) => { console.error(e); reportCrash(e); window.fkFailed?.(); });

