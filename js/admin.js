/* Admin-Dashboard und App-Info: Auslastung, Kosten und wo die Daten liegen. Die Zahlen gibt die Datenbank nur Konten aus der Tabelle „admins“. */
import { esc, icon } from './util.js';
import { state } from './state.js';
import { openSheet, refreshSheet, sheetOpen, alertBox, toast, share } from './ui.js';
import { errorText } from './data.js';
import { CHECKED, appInfo } from './appinfo.js';
import { LIMITS, backup, fill, keepAlive, lasts, runState, size, todo } from './limits.js';

const REPO = 'Santi-v3/familienkasse';
const LINKS = {
  usage: 'https://supabase.com/dashboard/org/_/usage',
  billing: 'https://supabase.com/dashboard/org/_/billing',
  actions: `https://github.com/${REPO}/actions`,
  team: 'https://supabase.com/dashboard/org/_/team',
  security: 'https://supabase.com/dashboard/account/security',
  access: `https://github.com/${REPO}/settings/access`,
};
let data = null; // null = lädt noch
let loadedAt = 0;

export function openAdmin() {
  if (!state.isAdmin) return;
  openSheet({ id: 'admin', title: 'Admin-Dashboard', left: 'Schließen', right: 'Neu laden', rightAct: 'admin-refresh', body });
  if (!data || Date.now() - loadedAt > 5 * 60e3) refreshAdmin();
}
/** Der Text steht sofort da; was nur die Datenbank weiß, kommt nach. */
export function openInfo() {
  if (!state.isAdmin) return;
  openSheet({ id: 'app-info', title: 'App-Info', left: 'Schließen', body: infoBody });
  if (!data) refreshAdmin();
}

async function readGithub() {
  const get = async (path) => {
    const r = await fetch(`https://api.github.com/repos/${REPO}${path}`);
    if (!r.ok) throw new Error(`GitHub antwortet mit ${r.status}`);
    return r.json();
  };
  const last = async (path) => (await get(`/actions/${path}`)).workflow_runs[0];
  const [repo, { workflows }, tests, awake, pages] = await Promise.all([
    get(''), get('/actions/workflows'), last('workflows/ci.yml/runs?branch=main&per_page=1'), last('workflows/keepalive.yml/runs?per_page=1'), last('runs?event=dynamic&per_page=1'),
  ]);
  const withDate = (s, run) => ({ ...s, at: run?.updated_at });
  return {
    bytes: repo.size * 1024,
    pages: withDate(runState(pages), pages), tests: withDate(runState(tests), tests),
    awake: withDate(keepAlive(workflows.find((w) => w.path.endsWith('/keepalive.yml')), awake), awake),
  };
}
export async function refreshAdmin() {
  const button = document.querySelector('#sheetRight');
  if (button) button.disabled = true;
  const { admin } = state.backend;
  const [stats, github, signupOpen] = (await Promise.allSettled([admin.stats(), readGithub(), admin.signupOpen()]))
    .map((r) => { if (r.status === 'rejected') console.error(r.reason); return r.value; });
  data = { stats, github, signupOpen };
  loadedAt = Date.now();
  if (!sheetOpen('admin') && !sheetOpen('app-info')) return;
  refreshSheet();
  if (button) button.disabled = false;
}

/** Jemand hat das Passwort vergessen: Link erstellen und selbst verschicken. */
export async function sendResetLink() {
  const email = await alertBox({
    title: 'Passwort zurücksetzen', message: 'Mit welcher E-Mail meldet sich die Person an?', input: '', type: 'email', placeholder: 'name@beispiel.de',
    buttons: [{ label: 'Abbrechen', value: null }, { label: 'Link erstellen', value: true, style: 'strong' }],
  });
  if (!email) return;
  let url;
  try { url = await state.backend.admin.resetLink(email); } catch (e) { toast(errorText(e)); return; }
  if (!url) { toast('Mit dieser E-Mail gibt es kein Konto.'); return; }
  const text = `Hier kannst du ein neues Passwort für die Familienkasse wählen. Der Link gilt eine Stunde und nur einmal:\n${url}`;
  // Teilen klappt auf dem iPhone nur direkt nach einem Fingertipp, darum der Zwischenschritt
  if (await alertBox({ title: 'Link ist fertig', message: 'Schick ihn nur an die Person selbst: Wer ihn hat, kommt in ihr Konto.', buttons: [{ label: 'Abbrechen', value: null }, { label: 'Verschicken', value: true, style: 'strong' }] })) share({ text }, text, 'Link kopiert, jetzt z. B. in WhatsApp einfügen');
}

/* ---------- Zeichnen ---------- */
const section = (title, rows, foot = '') => `<div class="section"><div class="section-head"><h2>${title}</h2></div><div class="list">${rows}</div>${foot ? `<p class="section-foot">${foot}</p>` : ''}</div>`;
const missing = '<div class="cell"><span class="muted">Gerade nicht erreichbar.</span></div>';
const when = (iso) => (iso ? new Date(iso).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const row = (title, value, sub = '') => `<div class="cell"><span class="cell-main"><span class="cell-title wrap">${title}</span>${sub ? `<span class="cell-sub">${sub}</span>` : ''}</span><span class="cell-value">${value}</span></div>`;
const badge = ({ text, level }) => `<span class="ad-state ${level}">${esc(text)}</span>`;
const link = (title, sub, url) => `<a class="cell" href="${url}" target="_blank" rel="noopener"><span class="cell-main"><span class="cell-title">${title}</span><span class="cell-sub">${sub}</span></span>${icon('chevron', 'chev')}</a>`;
function meter(title, used, limit, more = '') {
  const f = fill(used, limit);
  return `<div class="cell ad-meter"><p><b>${title}</b><span>${f.text}</span></p>
    <div role="img" aria-label="${title}: ${f.text} belegt"><i class="${f.level === 'ok' ? '' : `ad-${f.level}`}" style="width:${f.percent}%"></i></div>
    <p class="cell-sub"><span>${size(used)} von ${size(limit)}</span><span>${more}</span></p></div>`;
}

function top() {
  const { stats, github } = data;
  const [first, ...rest] = todo(data);
  const card = (level, name, title, text) => `<div class="ad-top"><span class="icon ad-${level}">${icon(name)}</span><span><b>${title}</b><span>${text}</span></span></div>`;
  if (first) return card(first.level, 'bell', first.level === 'now' ? 'Jetzt handeln' : 'Bald ansehen', [first, ...rest].map((x) => `<span>${esc(x.text)}</span>`).join(''));
  if (!stats && !github) return card('wait', 'dots', 'Gerade nicht erreichbar', 'Prüfe dein Internet und tippe auf „Neu laden“.');
  if (!stats || !github) return card('wait', 'dots', 'Nicht alles geladen', 'Was da ist, sieht gut aus. Tippe später auf „Neu laden“.');
  return card('ok', 'check', 'Alles im grünen Bereich', 'Du musst nichts aufstocken.');
}

function body() {
  if (!data) return '<div class="ad-top"><span class="icon ad-wait">' + icon('dots') + '</span><span><b>Lade …</b><span>Zahlen von Datenbank und GitHub</span></span></div>';
  const { stats: s, github: g, signupOpen } = data;
  const tile = (value, text) => `<div class="ad-tile"><b>${value}</b><span>${text}</span></div>`;
  return `${top()}
    <div class="ad-tiles">${tile('0 €', 'Kosten im Monat')}${s ? tile(s.users, s.users === 1 ? 'Konto' : 'Konten') + tile(s.entries, s.entries === 1 ? 'Eintrag' : 'Einträge') + tile(s.devices, 'Geräte mit Mitteilungen') : ''}</div>
    ${section('Speicher', s ? meter('Datenbank', s.dbBytes, LIMITS.db) + meter(`Fotos (${s.files})`, s.fileBytes, LIMITS.files, lasts(s.fileBytes, LIMITS.files, s.fileBytes30)) : missing,
    `Eine leere Datenbank belegt schon rund 25 MB. Zum Aufstocken gibt es Supabase Pro für ${LIMITS.proPrice} im Monat: 8 GB Datenbank und 100 GB Fotos.`)}
    ${section('GitHub', g ? row('App veröffentlicht', badge(g.pages), when(g.pages.at)) + row('Automatische Tests', badge(g.tests), when(g.tests.at)) + row('Datenbank wach halten', badge(g.awake), when(g.awake.at) || 'läuft alle 3 Tage') + meter('Projektgröße', g.bytes, LIMITS.site) : missing,
    'GitHub Actions und die Webseite kosten nichts, solange das Projekt öffentlich ist.')}
    ${section('Betrieb', (s ? row('Offene Meldungen', s.reports) + row('Abstürze', s.crashes7, 'letzte 7 Tage') + row('Gruppen', s.groups) + row('Aktive Konten', `${s.active30} von ${LIMITS.users.toLocaleString('de-DE')}`, 'letzte 30 Tage') : missing)
      + (signupOpen === undefined ? '' : row('Registrierung', badge(signupOpen ? { text: 'offen', level: 'soon' } : { text: 'geschlossen', level: 'good' }), signupOpen ? 'Schließen, sobald alle dabei sind' : ''))
      + (s ? row('Automatische Sicherung', badge(backup(s.backupAt)), when(s.backupAt) || 'jede Woche') : ''),
    'Gesichert wird jede Woche, was neu oder geändert ist, ohne Fotos. Die Sicherung liegt in derselben Datenbank. Eine Kopie außerhalb bekommst du mit „Als Tabelle exportieren“ in den Einstellungen.')}
    ${section('Hilfe für andere', `<button class="cell" data-act="admin-reset"><span class="cell-main"><span class="cell-title">Passwort zurücksetzen</span><span class="cell-sub">Link erstellen und verschicken</span></span>${icon('chevron', 'chev')}</button>`, 'Für alle, die ihr Passwort vergessen haben. Du siehst das Passwort dabei nicht.')}
    ${section('Direkt beim Anbieter', link('Datenverkehr', 'Supabase, 5 GB im Monat frei', LINKS.usage) + link('Tarif und Rechnungen', 'Supabase', LINKS.billing) + link('Alle Abläufe', 'GitHub Actions', LINKS.actions),
    `Datenverkehr und Rechnungen kann die App nicht selbst abfragen. Die 0 € gelten, weil Supabase und GitHub im Gratis-Tarif laufen. Tarif und Grenzen geprüft am ${LIMITS.checked}.`)}`;
}

function infoBody() {
  const names = state.members.filter((m) => m.userId && !m.archived).map((m) => m.name);
  const parts = appInfo({ group: state.household?.name, names, admins: data?.stats?.admins, signupOpen: data?.signupOpen });
  return `<div class="ad-top"><span class="icon ad-ok">${icon('key')}</span><span><b>Eure Daten liegen in Frankfurt</b><span>Lesen können sie alle in der Gruppe und du über dein Supabase-Konto.</span></span></div>
    ${parts.map((p) => section(p.title, p.rows.map((r) => row(esc(r.title), '', esc(r.text))).join(''), esc(p.foot || ''))).join('')}
    ${section('Selbst nachsehen', link('Wer in deinem Supabase-Konto ist', 'Supabase, Team', LINKS.team) + link('Zwei-Faktor-Anmeldung', 'Supabase, Sicherheit', LINKS.security) + link('Wer das Programm ändern darf', 'GitHub, Zugriff', LINKS.access),
    `Alle Angaben geprüft am ${CHECKED}.`)}`;
}
