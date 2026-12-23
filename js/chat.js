/* Einsteins Chat: von oben hereinziehen, fragen, Antwort lesen. Er liest nur, ändern kann er nichts.
   Getippte Fragen beantwortet die KI (ai.js, Server-Funktion „einstein“). Vorschläge, und alles ohne Internet
   oder ohne Kontingent, beantworten feste Regeln auf dem Gerät (answers.js). Der Verlauf wird nirgends gespeichert. */
import { $, esc, eur, icon, today } from './util.js';
import { expenses, me, payments, prefs, state } from './state.js';
import { withTimeout } from './store.js';
import { converse } from './ai.js';
import { answer, suggestions } from './answers.js';
import { quipper } from './einstein.js';
import { hush, speak } from './talk.js';
import { reset, slideOut, swipe } from './swipe.js';

const chat = $('#chat');
const PATIENCE = 45000;
const turns = []; // { role: 'user'|'assistant', content, quip?, note? }
const quip = quipper();
let busy = false;
let resting = null; // { why, until }: Solange fragt die App die KI gar nicht erst

/** Die Kasse, wie sie in diesem Moment ist: Neues von eben zählt schon mit. */
const bookNow = () => ({
  today: today(), me: me()?.id || null, group: state.household?.name || '', people: [...state.members].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((m) => ({ id: m.id, name: m.name, active: !m.archived })),
  occasions: state.groups, expenses: expenses(), payments: payments(), series: [...state.expenses, ...state.payments],
  simplify: Boolean(state.household?.settings?.simplify), settleDay: state.household?.settings?.settleDay,
});

const CAN = 'Ich kann dir sagen, was offen ist, was ihr ausgegeben habt und wie etwas in der App geht.';
const SORRY = {
  aus: `Das verstehe ich ohne KI nicht. ${CAN} Die KI-Antworten kannst du in den Einstellungen einschalten.`,
  offline: `Dafür brauche ich Internet. ${CAN}`,
  einrichten: `Dafür brauche ich eine KI, und die ist noch nicht eingerichtet. ${CAN}`,
  kontingent: `Für heute sind die kostenlosen KI-Antworten aufgebraucht, morgen geht es weiter. ${CAN}`,
  limit: `Du hast mich heute schon sehr viel gefragt. Morgen geht es weiter. ${CAN}`,
  gruppe: 'Du bist gerade in keiner Gruppe, darum kenne ich keine Ausgaben. Ich kann dir aber sagen, wie etwas in der App geht.',
  stoerung: 'Da ist gerade etwas schiefgegangen. Frag mich gleich noch einmal.',
};
const nextDay = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); }; // dann beginnt das neue Kontingent
/** Warum die KI gerade nicht gefragt wird; leer, wenn alles bereit ist. */
function why() {
  if (!prefs.ai || !state.backend?.ask) return 'aus';
  if (!state.household) return 'gruppe';
  if (!navigator.onLine) return 'offline';
  if (resting && Date.now() < resting.until) return resting.why;
  return '';
}

/** Fragt die KI. Klappt das nicht, hilft die feste Antwort, falls es eine gibt. */
async function think(question, history, book) {
  const own = answer(question, book);
  let reason = why();
  if (!reason) {
    try {
      const r = await converse({ question, history, book, send: (body) => withTimeout(state.backend.ask(body), PATIENCE) });
      if (r.text) return { content: r.text, note: r.unsure.length ? `Bitte nachprüfen: ${r.unsure.map((c) => eur(c)).join(', ')} steht so nicht in der Kasse.` : '' };
      reason = r.error;
      if (reason === 'einrichten') resting = { why: reason, until: Infinity };
      if (reason === 'kontingent' || reason === 'limit') resting = { why: reason, until: nextDay() };
    } catch (e) { console.warn('KI nicht erreichbar', e); reason = navigator.onLine ? 'stoerung' : 'offline'; }
  }
  return { content: own || SORRY[reason] || SORRY.stoerung, note: '' };
}

/* ---------- Zeichnen ---------- */
/** Betrag und Euro-Zeichen, Tag und Monat bleiben in einer Zeile. */
const stick = (text) => text.replace(/(\d) (?=€)/g, '$1\u00a0').replace(/(\d\.) (?=[A-ZÄ])/g, '$1\u00a0');
const face = '<span class="face"><img src="icons/icon-192.png" alt=""><img src="media/einstein-spricht.png" alt=""></span>';
/** Was in der Blase steht: die Auskunft, manchmal mit einem Spruch dahinter. Die KI bekommt später nur die Auskunft. */
const whole = (t) => (t.quip ? `${t.content}${t.content.includes('\n') ? '\n' : ' '}${t.quip}` : t.content);
const bubble = (t) => `<div class="said ${t.role === 'user' ? 'mine' : ''}"><p>${esc(whole(t))}</p>${t.note ? `<small>${icon('info')}${esc(t.note)}</small>` : ''}</div>`;
function build() {
  chat.innerHTML = `
    <header class="chat-nav">${face}<div><h2 id="chatTitle" tabindex="-1" autofocus>Einstein</h2><p id="chatSub"></p></div><button type="button" class="nav-btn bold" data-close>Fertig</button></header>
    <div class="chat-log" id="chatLog"></div>
    <span class="visually-hidden" role="status" id="chatStatus"></span>
    <div class="chat-tips" id="chatTips" role="group" aria-label="Vorschläge"></div>
    <form class="chat-form" id="chatForm"><input id="chatIn" type="text" maxlength="300" placeholder="Frag mich etwas" aria-label="Frage an Einstein" autocomplete="off" enterkeyhint="send"><button type="submit" aria-label="Fragen">${icon('arrowUp')}</button></form>`;
}
function drawFrame() {
  const off = why();
  $('#chatSub').textContent = off ? 'Feste Antworten, ohne KI' : 'KI von Cloudflare, kann sich irren';
  const asked = new Set(turns.map((t) => t.content));
  const tips = suggestions(bookNow()).filter((q) => !asked.has(q));
  $('#chatTips').classList.toggle('first', !turns.length);
  $('#chatTips').innerHTML = busy ? '' : tips.map((q) => `<button type="button" class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('');
}
function drawLog() {
  const name = me()?.name;
  const hello = `Miau${name ? `, ${name}` : ''}! Was möchtest du wissen? Ich kenne alle Einträge und weiß, wie die App geht. Ändern kann ich nichts.`;
  $('#chatLog').innerHTML = `${bubble({ role: 'assistant', content: hello })}${turns.map(bubble).join('')}${busy ? '<div class="said wait" id="chatWait"><p aria-hidden="true"><i></i><i></i><i></i></p></div>' : ''}`;
  scrollDown();
}
const scrollDown = () => { const log = $('#chatLog'); log.scrollTop = log.scrollHeight; };

/* ---------- Fragen ---------- */
/** @param {boolean} quick  Vorschlag angetippt: Den beantworten die festen Regeln sofort, das spart Kontingent */
async function ask(question, quick = false) {
  if (busy || !question) return;
  hush();
  const history = turns.map(({ role, content }) => ({ role, content }));
  turns.push({ role: 'user', content: question });
  busy = true;
  drawFrame(); drawLog();
  const book = bookNow();
  const own = quick && answer(question, book);
  if (!own) $('#chatStatus').textContent = 'Einstein denkt nach …';
  const reply = own ? { content: own, note: '' } : await think(question, history, book);
  busy = false;
  turns.push({ role: 'assistant', ...reply, content: stick(reply.content), quip: reply.note || Object.values(SORRY).includes(reply.content) ? '' : quip(question, reply.content) });
  drawFrame(); drawLog();
  if (!chat.open) return; // schon geschlossen: beim nächsten Öffnen steht die Antwort da
  const { note } = turns.at(-1); const content = whole(turns.at(-1));
  $('#chatStatus').textContent = [content, note].filter(Boolean).join(' ');
  speak($('.chat-nav .face', chat), $('.said:last-child p', chat), content, Math.max(1, Math.ceil(content.length / 70)));
}

/* ---------- Öffnen und schließen ---------- */
export const canChat = () => Boolean(prefs.einstein && state.backend && state.loaded.has('members') && $('#hello').hidden && !document.querySelector('dialog[open]'));
export function openChat() {
  if (!canChat()) return;
  if (!chat.firstChild) build();
  reset(chat); fit();
  chat.showModal();
  drawFrame(); drawLog();
}
async function leave(dir) {
  hush();
  document.activeElement?.blur?.(); // Tastatur zu
  await slideOut(chat, dir);
  chat.close(); reset(chat);
}
/** Mit offener Tastatur bleibt nur der Platz darüber; sonst läge das Eingabefeld dahinter. */
function fit() {
  const v = window.visualViewport;
  if (!v || v.scale > 1.01) return;
  chat.style.setProperty('--h', `${Math.round(v.height)}px`);
  chat.style.setProperty('--top', `${Math.round(v.offsetTop)}px`);
  chat.classList.toggle('typing', innerHeight - v.height > 120);
  if (chat.open) scrollDown();
}
for (const type of ['resize', 'scroll']) window.visualViewport?.addEventListener(type, () => { if (chat.open) fit(); });

const inHeader = (el) => Boolean(el.closest('.chat-nav'));
swipe(chat, { up: () => leave('up'), down: () => leave('down'), right: () => leave('right'), edge: true, ready: (dir, target) => (dir === 'right' ? target !== chat : inHeader(target)) });
chat.addEventListener('cancel', (e) => { e.preventDefault(); leave('up'); }); // Escape
chat.addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#chatIn');
  const question = input.value.trim();
  if (busy || !question) return;
  input.value = '';
  ask(question);
});
chat.addEventListener('click', (e) => {
  const tip = e.target.closest('[data-q]');
  if (tip) ask(tip.dataset.q, true);
  else if (e.target.closest('[data-close]') || e.target === chat) leave('up');
  else if (e.target.closest('.chat-log')) hush(); // Antwort gleich ganz zeigen
});
for (const type of ['online', 'offline']) addEventListener(type, () => { if (chat.open) drawFrame(); });
