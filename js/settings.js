/* Tab Einstellungen: Profil, Mitteilungen, Aufteilen, Darstellung, Daten, Konto. */
import { esc, icon, chevron, MEMBER_COLORS } from './util.js';
import { state, prefs, setPref, changed, me, memberColor } from './state.js';
import { openSheet, toast, promptBox, alertBox, confirmBox } from './ui.js';
import { patch, uploadPhoto, deletePhoto } from './data.js';
import { canPush, pushState, enablePush, disablePush, syncPushPrefs } from './push.js';
import { device, isInstalled } from './install.js';
import { VERSION } from './version.js';
import { avatar, loading, navRow } from './views.js';

const toggle = (key, title, on, disabled = false) => `<label class="cell"><span class="cell-main"><span class="cell-title wrap">${title}</span></span><input type="checkbox" class="switch" data-setting="${key}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}></label>`;
const section = (title, rows, foot = '') => `<div class="section">${title ? `<div class="section-head"><h2>${title}</h2></div>` : ''}<div class="list">${rows}</div>${foot ? `<p class="section-foot">${foot}</p>` : ''}</div>`;

let push = 'off';
/** Fragt den Zustand der Mitteilungen ab; er steht nur im Browser, nicht in den Daten. */
export async function refreshPush() { const now = await pushState().catch(() => 'off'); if (now !== push) { push = now; changed(); } }

export function settingsView() {
  if (!state.loaded.has('members')) return loading('Einstellungen');
  const m = me();
  const demo = [...state.members, ...state.groups, ...state.expenses, ...state.payments].some((x) => x.demo);
  return `<h1 class="large-title">Einstellungen</h1>
    ${m ? `<div class="section"><div class="list"><button class="cell profile" data-act="profile">${avatar(m.id, 'l')}
        <span class="cell-main"><span class="cell-title">${esc(m.name)}</span><span class="cell-sub">Name, Foto und Farbe</span></span>${chevron()}</button></div></div>` : ''}
    ${pushSection()}
    ${section('Aufteilen',
    toggle('simplify', 'Schulden zusammenfassen', state.household?.settings?.simplify),
    'Aus: Jeder zahlt direkt an die Person, die für ihn ausgelegt hat. An: Die App verrechnet über mehrere Personen, damit weniger Überweisungen nötig sind. Gilt für die ganze Gruppe.')}
    ${section('', toggle('suggest', 'Letzte Aufteilung vorschlagen', prefs.suggest), 'Zeigt beim Eintragen einen Knopf mit den Anteilen vom letzten Mal, z. B. „Mama 2, Papa 1“. Gilt nur auf diesem Gerät.')}
    ${section('Einstein', toggle('einstein', 'Einstein anzeigen', prefs.einstein) + toggle('sound', 'Beim Öffnen miauen', prefs.sound && prefs.einstein, !prefs.einstein),
    'Einstein ist die Hauskatze. Er begrüßt dich und erklärt die Zahlen. Er rechnet nur auf deinem Gerät. Ist das iPhone stumm geschaltet, bleibt auch er still.')}
    ${section('Darstellung', `<div class="cell"><div class="seg grow">${[['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([v, l]) => `<button class="${prefs.theme === v ? 'on' : ''}" aria-pressed="${prefs.theme === v}" data-act="theme" data-id="${v}">${l}</button>`).join('')}</div></div>`,
    'Die Schriftgröße übernimmt die App vom iPhone: Einstellungen → Anzeige & Helligkeit → Textgröße.')}
    ${section('App und Daten', navRow('install', 'Als App installieren') + navRow('export', 'Als Tabelle exportieren') + (demo ? '<button class="cell destructive" data-act="clear-demo">Beispieldaten entfernen</button>' : ''))}
    ${section('Hilfe', navRow('support', 'Fehler oder Wunsch melden') + toggle('reports', 'Abstürze automatisch melden', prefs.reports), `Nur die technische Fehlermeldung, keine Beträge oder Namen. Version ${VERSION}.`)}
    ${section('Konto', `<div class="cell"><span class="cell-main"><span class="cell-title">E-Mail</span></span><span class="cell-value ellipsis">${esc(state.email)}</span></div>
      ${navRow('password', 'Passwort ändern')}<button class="cell destructive" data-act="logout">Abmelden</button><button class="cell destructive" data-act="delete-account">Konto löschen</button>`)}`;
}

function pushSection() {
  if (canPush() && push !== 'blocked') {
    const on = push === 'on';
    const kind = (k, title) => toggle(`push.${k}`, title, prefs.push[k]);
    return section('Mitteilungen', toggle('push', 'Mitteilungen', on)
      + (on ? kind('entries', 'Neue Einträge') + kind('changes', 'Änderungen und Gelöschtes') + kind('reminders', 'Erinnerungen ans Zahlen') : ''),
    'Du bekommst nur Bescheid, wenn dich ein Eintrag betrifft.');
  }
  const why = push === 'blocked' ? 'Mitteilungen sind für diese App ausgeschaltet. Du kannst sie in den Einstellungen deines Geräts wieder erlauben.'
    : !state.backend?.push ? 'In der Demo gibt es keine Mitteilungen.'
      : device() !== 'other' && !isInstalled() ? 'Dafür muss die App auf dem Home-Bildschirm liegen: unten „Als App installieren“ öffnen, dann die App über das Symbol starten.'
        : 'Dieser Browser unterstützt keine Mitteilungen.';
  return section('Mitteilungen', toggle('push', 'Mitteilungen', false, true), why);
}

/* ---------- Schalter ---------- */
export async function changeSetting(el) {
  const key = el.dataset.setting;
  const on = el.checked;
  if (['suggest', 'reports', 'einstein', 'sound'].includes(key)) setPref(key, on);
  else if (key === 'simplify') {
    try { state.household = await state.backend.updateHousehold({ settings: { ...state.household.settings, simplify: on } }); } catch (e) { setupHint(e); }
    changed();
  } else if (key === 'push') {
    el.disabled = true;
    try {
      if (on) { if (await enablePush()) toast('Mitteilungen sind an'); } else await disablePush();
    } catch (e) { setupHint(e); }
    push = await pushState();
    changed();
    if (el.isConnected) { el.disabled = false; el.checked = push === 'on'; }
  } else if (key.startsWith('push.')) {
    setPref('push', { ...prefs.push, [key.slice(5)]: on });
    syncPushPrefs().catch(setupHint);
  }
}
function setupHint(e) {
  console.error(e);
  alertBox({ title: 'Noch nicht eingerichtet', message: /fetch|network/i.test(e?.message || '') && !/function/i.test(e?.message || '') ? 'Keine Verbindung. Bitte später noch einmal versuchen.' : 'Dafür fehlt noch ein Schritt in Supabase. Die Anleitung steht in der README unter „Mitteilungen einrichten“.', buttons: [{ label: 'OK', value: true, style: 'strong' }] });
}

export function applyTheme() {
  const root = document.documentElement;
  if (prefs.theme === 'auto') delete root.dataset.theme; else root.dataset.theme = prefs.theme;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    const dark = prefs.theme === 'auto' ? m.media.includes('dark') : prefs.theme === 'dark';
    m.content = dark ? '#000000' : '#f2f2f7';
  });
}

/* ---------- Profil ---------- */
let uploading = false;
export function openProfile() {
  openSheet({
    id: 'profile', title: 'Profil', left: 'Fertig',
    body: () => {
      const m = me();
      if (!m) return null;
      return `<div class="profile-head">${uploading ? '<span class="av xl"><span class="spin"></span></span>' : avatar(m.id, 'xl')}
          <label class="link">${m.photo ? 'Foto ändern' : 'Foto hinzufügen'}<input type="file" accept="image/*" id="profilePhoto" hidden></label></div>
        <div class="section"><div class="list">
          ${navRow('rename-me', 'Name', m.name)}
          ${m.photo ? '<button class="cell destructive" data-act="remove-photo">Foto entfernen</button>' : ''}
        </div></div>
        <div class="section"><div class="section-head"><h2>Farbe</h2></div><div class="list"><div class="cell swatches">${MEMBER_COLORS.map((c, i) => `<button class="${memberColor(m.id) === c ? 'on' : ''}" style="background:${c}" data-act="my-color" data-id="${c}" aria-label="Farbe ${i + 1}">${icon('check')}</button>`).join('')}</div></div>
        <p class="section-foot">Dein Name gilt in allen deinen Gruppen. Foto und Farbe gelten nur in dieser.</p></div>`;
    },
  });
}
export async function setProfilePhoto(file) {
  const m = me();
  uploading = true; changed();
  const id = await uploadPhoto(await cropSquare(file, 400));
  uploading = false;
  if (id && (await patch('members', m.id, { photo: id })) && m.photo) deletePhoto(m.photo);
  changed();
}
export async function removeProfilePhoto() { const m = me(); if (await patch('members', m.id, { photo: '' })) deletePhoto(m.photo); }
export const setMyColor = (color) => patch('members', me().id, { color });
export async function renameMe() {
  const n = await promptBox('Dein Name', me().name);
  if (!n || !(await patch('members', me().id, { name: n.slice(0, 40) }))) return;
  try { await state.backend.setName?.(n.slice(0, 40)); } catch (e) { console.error(e); toast('Der Name ist erst in dieser Gruppe geändert.'); }
}
/** Quadratischer Ausschnitt aus der Mitte. */
async function cropSquare(file, size) {
  try {
    const bmp = await createImageBitmap(file);
    const side = Math.min(bmp.width, bmp.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    canvas.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
    return (await new Promise((r) => { canvas.toBlob(r, 'image/jpeg', 0.85); })) || file;
  } catch { return file; }
}

/* ---------- Konto ---------- */
export async function changePassword() {
  if (!state.backend.changePassword) { toast('In der Demo nicht möglich'); return; }
  const pw = await alertBox({ title: 'Neues Passwort', message: 'Mindestens 8 Zeichen.', input: '', type: 'password', buttons: [{ label: 'Abbrechen', value: null }, { label: 'Ändern', value: true, style: 'strong' }] });
  if (pw === null) return;
  if (pw.length < 8) { toast('Bitte mindestens 8 Zeichen.'); return; }
  try { await state.backend.changePassword(pw); toast('Passwort geändert'); } catch (e) { toast(e.message); }
}
export async function deleteAccount() {
  if (!state.backend.deleteAccount) { toast('In der Demo nicht möglich'); return; }
  if (!(await confirmBox('Konto endgültig löschen?', 'Du kannst dich danach nicht mehr anmelden. Deine Einträge bleiben für die anderen erhalten. Gruppen, in denen nur du bist, werden gelöscht.', 'Löschen', true))) return;
  try {
    await disablePush().catch(() => {});
    await state.backend.deleteAccount();
  } catch (e) { setupHint(e); }
}
