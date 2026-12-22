/* Bildschirme vor der App: anmelden, Konto erstellen, Gruppe beitreten oder anlegen.
   Jeder Ablauf liefert ein Promise und kehrt erst zurück, wenn der Schritt geschafft ist. */
import { $, esc, icon, chevron } from './util.js';
import { isOffline, withTimeout } from './store.js';
import { installGuide, device, isInstalled } from './install.js';

const gate = $('#gate');

export function showGate(html) {
  gate.onclick = gate.onsubmit = null;
  gate.innerHTML = `<div class="gate-inner">
    <img class="app-icon" src="icons/icon-192.png" alt="">
    <h1>Familienkasse</h1>
    ${html}</div>`;
  gate.hidden = false;
  gate.scrollTop = 0;
  document.body.classList.add('locked');
}
export function hideGate() {
  gate.onclick = gate.onsubmit = null;
  gate.hidden = true;
  gate.innerHTML = '';
  document.body.classList.remove('locked');
}

/** Supabase wirft nicht, sondern liefert { error }. Hier wird daraus ein Fehler, auch nach Zeitüberschreitung. */
export async function run(query, ms) {
  const { data, error, status } = await withTimeout(query, ms);
  if (error) throw Object.assign(new Error(error.message || 'Fehler'), { code: error.code, status });
  return data;
}

export function friendly(e) {
  const m = String(e?.message || e || '');
  if (/invalid login/i.test(m)) return 'E-Mail oder Passwort stimmt nicht.';
  if (/already registered|already exists/i.test(m)) return 'Mit dieser E-Mail gibt es schon ein Konto. Bitte anmelden.';
  if (/email not confirmed/i.test(m)) return 'Bitte zuerst die E-Mail bestätigen.';
  if (/signups? not allowed|signup is disabled/i.test(m)) return 'Neue Konten sind gerade ausgeschaltet. Frag die Person, die die Familienkasse eingerichtet hat.';
  if (/password/i.test(m) && /(6|8|short|weak|least)/i.test(m)) return 'Das Passwort ist zu kurz, bitte mindestens 8 Zeichen.';
  if (/rate limit|too many/i.test(m)) return 'Zu viele Versuche. Bitte ein paar Minuten warten.';
  if (isOffline(e)) return 'Keine Verbindung. Bitte Internet prüfen.';
  if (/invite/i.test(m)) return 'Diese Einladung gilt nicht mehr.';
  return m || 'Etwas ist schiefgelaufen.';
}

function message(text, ok = false) {
  const m = $('.gate-msg', gate);
  if (m) { m.textContent = text || ''; m.className = `gate-msg ${ok ? 'ok' : 'bad'}`; }
}
/** Führt beim Absenden `work` aus, sperrt solange alles und zeigt Fehler verständlich an. */
function onSubmit(work) {
  gate.onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target;
    const lock = (on) => form.querySelectorAll('button,input').forEach((el) => { el.disabled = on; });
    lock(true); message('');
    try { await work(form); } catch (err) { console.error(err); message(friendly(err)); } finally { if (form.isConnected) lock(false); }
  };
}

const field = (label, attrs) => `<label class="cell field"><span>${label}</span><input ${attrs}></label>`;
const EMAIL = field('E-Mail', 'type="email" id="gEmail" autocomplete="username" inputmode="email" placeholder="name@beispiel.de" required');
const submit = (label) => `<p class="gate-msg" role="alert"></p><button class="btn primary wide" style="margin-top:10px">${label}</button>`;
const installHint = () => (device() !== 'other' && !isInstalled()
  ? `<div class="section"><div class="section-head"><h2>Tipp: erst als App installieren</h2></div><div class="list">${installGuide()}</div></div>` : '');

/* Mit Einladung kommt die Installation erst nach dem Beitritt: Die App auf dem
   Home-Bildschirm hat einen eigenen Speicher und würde den Link nicht kennen. */
const FORMS = {
  login: (invited) => `<p class="lead">${invited ? 'Melde dich an, um die Einladung anzunehmen.' : 'Melde dich an, um eure gemeinsame Kasse zu sehen.'}</p>
    ${invited ? '' : installHint()}
    <form class="section" data-form="login">
      <div class="list">${EMAIL}${field('Passwort', 'type="password" id="gPw" autocomplete="current-password" placeholder="Pflichtfeld" required')}</div>
      ${submit('Anmelden')}
    </form>
    <div class="gate-links"><button data-g="signup">Neu hier? Konto erstellen</button><button data-g="forgot">Passwort vergessen?</button><a href="?demo">Ohne Konto ausprobieren (Demo)</a></div>`,
  signup: (invited) => `<p class="lead">${invited ? 'Du wurdest eingeladen! Erstelle dein Konto, dann bist du dabei.' : 'Jede Person braucht ein eigenes Konto.'}</p>
    ${invited ? '' : installHint()}
    <form class="section" data-form="signup">
      <div class="list">${field('Dein Name', 'id="gMe" autocomplete="given-name" maxlength="40" placeholder="So sehen dich die anderen" required')}
        ${EMAIL}${field('Passwort', 'type="password" id="gPw" autocomplete="new-password" minlength="8" placeholder="mind. 8 Zeichen" required')}</div>
      <p class="section-foot">Das iPhone schlägt ein sicheres Passwort vor und merkt es sich. Später reicht Face ID.</p>
      ${submit('Konto erstellen')}
    </form>
    <div class="gate-links"><button data-g="login">Ich habe schon ein Konto</button></div>`,
  forgot: () => `<p class="lead">Wir schicken dir einen Link zum Zurücksetzen.</p>
    <form class="section" data-form="forgot">
      <div class="list">${EMAIL}</div>
      <p class="section-foot">Kommt keine E-Mail an? Dann frag die Person, die die Familienkasse eingerichtet hat.</p>
      ${submit('Link senden')}
    </form>
    <div class="gate-links"><button data-g="login">Zurück zur Anmeldung</button></div>`,
};

/** Anmelden oder Konto erstellen. @returns {Promise<object>} die Sitzung */
export function loginFlow(sb, invited) {
  return new Promise((resolve) => {
    const home = location.origin + location.pathname;
    const draw = (name) => {
      showGate(FORMS[name](invited));
      gate.onclick = (e) => { const b = e.target.closest('button[data-g]'); if (b) draw(b.dataset.g); };
      onSubmit(async () => {
        const email = $('#gEmail', gate).value.trim();
        const password = $('#gPw', gate)?.value || '';
        if (name === 'login') resolve((await run(sb.auth.signInWithPassword({ email, password }))).session);
        else if (name === 'signup') {
          const data = await run(sb.auth.signUp({ email, password, options: { emailRedirectTo: home, data: { name: $('#gMe', gate).value.trim().slice(0, 40) } } }));
          if (data.session) { resolve(data.session); return; }
          draw('login');
          $('#gEmail', gate).value = email;
          message('Fast geschafft: Bitte die E-Mail bestätigen und dann hier anmelden.', true);
        } else {
          await run(sb.auth.resetPasswordForEmail(email, { redirectTo: home }));
          message('Falls es das Konto gibt, ist die E-Mail unterwegs.', true);
        }
      });
    };
    draw(invited ? 'signup' : 'login');
  });
}

export function newPasswordFlow(sb) {
  return new Promise((resolve) => {
    showGate(`<p class="lead">Wähle ein neues Passwort.</p>
      <form class="section"><div class="list">${field('Passwort', 'type="password" id="gPw" autocomplete="new-password" minlength="8" required')}</div>${submit('Speichern')}</form>`);
    onSubmit(async () => {
      await run(sb.auth.updateUser({ password: $('#gPw', gate).value }));
      history.replaceState(null, '', location.pathname);
      resolve();
    });
  });
}

/** Fragt einmalig nach dem Namen, falls das Konto noch keinen hat. */
export function nameFlow(sb) {
  return new Promise((resolve) => {
    showGate(`<p class="lead">Wie heißt du? So sehen dich die anderen in der Gruppe.</p>
      <form class="section"><div class="list">${field('Dein Name', 'id="gMe" autocomplete="given-name" maxlength="40" required')}</div>${submit('Weiter')}</form>`);
    onSubmit(async () => {
      const name = $('#gMe', gate).value.trim().slice(0, 40);
      await run(sb.auth.updateUser({ data: { name } }));
      resolve(name);
    });
  });
}

/**
 * Sind schon Personen ohne Konto eingetragen, kann das neue Konto eine davon übernehmen.
 * Das geht nur in diesem Moment, danach ist es fest.
 * @returns {Promise<string>} Kennung der Person oder '' für „ich bin neu“
 */
export function claimFlow(groupName, people) {
  return new Promise((resolve) => {
    showGate(`<p class="lead">In „${esc(groupName)}“ sind schon Personen ohne Konto eingetragen. Bist du eine davon?</p>
      <div class="section"><div class="list">
        ${people.map((p) => `<button class="cell" data-claim="${esc(p.id)}"><span class="cell-main"><span class="cell-title">Ja, ich bin ${esc(p.name)}</span></span>${chevron()}</button>`).join('')}
        <button class="cell action" data-claim="">${icon('plusCircle')}<span class="cell-main"><span class="cell-title">Nein, ich bin neu dabei</span></span></button>
      </div><p class="section-foot">Du übernimmst dann alle Einträge dieser Person. Das lässt sich später nicht mehr ändern.</p></div>`);
    gate.onclick = (e) => { const b = e.target.closest('[data-claim]'); if (b) { gate.onclick = null; resolve(b.dataset.claim); } };
  });
}

/* ---------- Einladungslinks ---------- */
/** Der Schlüssel steht hinter dem #, so landet er in keinem Server-Protokoll. */
export const inviteLink = (code) => `${location.origin}${location.pathname}#einladung=${code}`;
/** Liest den Schlüssel aus einem Link (oder allein eingefügt); '' wenn keiner drinsteht. */
export const readInvite = (text) => /einladung=([a-z0-9]{8,64})/i.exec(text || '')?.[1] || (/^\s*[a-z0-9]{8,64}\s*$/i.test(text || '') ? text.trim() : '');

/**
 * Einladung annehmen: Gruppe zeigen, bestätigen, beitreten.
 * @returns {Promise<{ id: string, joined: boolean }|null>}  null, wenn abgelehnt oder ungültig
 */
export async function inviteFlow(sb, { name, code }) {
  for (;;) {
    let group;
    try { group = await run(sb.rpc('preview_group', { p_code: code })); } catch (e) {
      if (!isOffline(e)) { await noticeScreen('Einladung nicht gültig', 'Dieser Link gilt nicht mehr. Bitte lass dir einen neuen schicken.'); return null; }
      await retryScreen('Keine Verbindung', 'Prüfe dein Internet und versuche es noch einmal.');
      continue;
    }
    if (group.joined) return { id: group.id, joined: false };
    if (!(await confirmInvite(name, group.name))) return null;
    const p_claim = group.people.length ? await claimFlow(group.name, group.people) : '';
    try { return { id: await run(sb.rpc('join_group', { p_code: code, p_member: name, p_claim })), joined: true }; } catch (e) {
      await retryScreen('Beitreten hat nicht geklappt', friendly(e));
    }
  }
}
const confirmInvite = (name, groupName) => new Promise((resolve) => {
  showGate(`<p class="lead">Hallo ${esc(name)}! Du bist eingeladen zu</p>
    <div class="section center"><h2 class="invite-name">${esc(groupName)}</h2>
      <p class="section-foot center">Alle in der Gruppe sehen deinen Namen und die gemeinsamen Einträge.</p>
      <button class="btn primary wide" data-yes style="margin-top:16px">Beitreten</button></div>
    <div class="gate-links"><button data-no>Nicht beitreten</button></div>`);
  gate.onclick = (e) => { const b = e.target.closest('[data-yes],[data-no]'); if (b) { gate.onclick = null; resolve(b.dataset.yes != null); } };
});

/**
 * Erster Schritt ohne Einladung: Link einfügen oder eine Gruppe anlegen.
 * @returns {Promise<{ id?: string, code?: string }>}
 */
export function groupFlow(sb, { name }) {
  return new Promise((resolve) => {
    showGate(`<p class="lead">Hallo ${esc(name)}! Leg eine Gruppe an und lade die anderen ein.</p>
      <form class="section" data-form="create">
        <div class="section-head"><h2>Neue Gruppe</h2></div>
        <div class="list">${field('Name', 'id="gName" value="Familie" maxlength="60" autocomplete="off" required')}</div>
        <button class="btn primary wide" style="margin-top:12px">Gruppe anlegen</button>
      </form>
      <form class="section" data-form="join">
        <div class="section-head"><h2>Schon eingeladen?</h2></div>
        <div class="list"><label class="cell"><input class="title-input" id="gLink" autocomplete="off" autocapitalize="off" placeholder="Einladungslink einfügen" aria-label="Einladungslink" required></label></div>
        <p class="section-foot">Tippe am besten direkt auf den Link, den du bekommen hast. Du kannst ihn auch kopieren und hier einfügen.</p>
        <button class="btn wide" style="margin-top:12px">Einladung öffnen</button>
      </form>
      <p class="gate-msg" role="alert"></p>
      <div class="gate-links"><button data-out>Abmelden</button></div>`);
    gate.onclick = (e) => { if (e.target.closest('[data-out]')) sb.auth.signOut({ scope: 'local' }).finally(() => location.reload()); };
    onSubmit(async (form) => {
      if (form.dataset.form === 'create') { resolve({ id: await run(sb.rpc('create_group', { p_name: $('#gName', gate).value.trim(), p_member: name })) }); return; }
      const code = readInvite($('#gLink', gate).value);
      if (!code) { message('Das ist kein Einladungslink. Er enthält „einladung=“.'); return; }
      resolve({ code });
    });
  });
}

/** Nach dem ersten Beitritt im Browser: jetzt als App aufs Handy. */
export const installFlow = () => new Promise((resolve) => {
  if (device() === 'other' || isInstalled()) { resolve(); return; }
  showGate(`<p class="lead">Geschafft, du bist dabei! Leg die Familienkasse jetzt als App auf dein Handy.</p>
    <div class="section"><div class="list">${installGuide()}</div>
      <p class="section-foot">Beim ersten Öffnen der App meldest du dich einmal mit derselben E-Mail und demselben Passwort an. Danach bleibst du angemeldet.</p>
      <button class="btn wide" data-next style="margin-top:16px">Erst mal im Browser weiter</button></div>`);
  gate.onclick = (e) => { if (e.target.closest('[data-next]')) { gate.onclick = null; resolve(); } };
});

const noticeScreen = (title, text) => new Promise((resolve) => {
  showGate(`<div class="section center"><h2>${esc(title)}</h2><p class="lead">${esc(text)}</p><button class="btn primary wide" data-ok>Weiter</button></div>`);
  gate.onclick = (e) => { if (e.target.closest('[data-ok]')) { gate.onclick = null; resolve(); } };
});

/** Hinweis mit „Erneut versuchen“; kehrt erst nach dem Antippen zurück. */
export const retryScreen = (title, text) => new Promise((resolve) => {
  showGate(`<div class="section center"><h2>${esc(title)}</h2><p class="lead">${esc(text)}</p>
    <button class="btn primary wide" data-retry>Erneut versuchen</button></div>`);
  gate.onclick = (e) => { if (e.target.closest('[data-retry]')) { gate.onclick = null; resolve(); } };
});

export function setupScreen(text) {
  showGate(`<p class="lead">${esc(text)}</p>
    <div class="section"><div class="list"><div class="cell"><span class="cell-main"><span class="cell-title wrap">Trage in <b>config.js</b> die Projekt-URL und den öffentlichen Schlüssel deines Supabase-Projekts ein (Anleitung in der README) und lade die Seite neu.</span></span></div></div></div>
    <div class="gate-links"><a href="?demo">Demo mit Beispieldaten ansehen</a></div>`);
}
