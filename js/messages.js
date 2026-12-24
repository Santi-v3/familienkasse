/* Nachrichten zu Ausgaben: schreiben, löschen und merken, was auf diesem Gerät schon gelesen ist. */
import { store } from './util.js';
import { state, me, changed } from './state.js';
import { newId, remove, save } from './data.js';
import { send } from './push.js';
import { audience, MAX_TEXT, settled, threadOf, unreadThreads } from './thread.js';

/* ---------- Gelesen ---------- */
let seen = null; // Kennungen der gelesenen Nachrichten; null: noch nicht bekannt
let seenKey = '';
function keep(ids) {
  seen = ids;
  store.set(seenKey, JSON.stringify([...ids]));
}
function readSoFar() {
  const key = `fk-gelesen-${state.household?.id || ''}`;
  if (key !== seenKey) {
    seenKey = key;
    try { seen = new Set(JSON.parse(store.get(key))); } catch { seen = null; }
    if (!store.get(key)) seen = null;
  }
  // Zum ersten Mal auf diesem Gerät. Nur mit frischen Daten, sonst käme Altes gleich danach als neu
  if (!seen && state.household && state.loaded.has('comments') && state.backend.store.isFresh()) keep(new Set(settled(state.comments, me()?.id)));
  return seen || new Set();
}
let memo = { from: [], value: [] }; // wird für jede Zeile der Liste gebraucht
/** @returns {{ expense: string, list: object[] }[]} */
export function unread() {
  const known = readSoFar();
  if (!seen) return [];
  const from = [state.comments, state.expenses, known, me()?.id];
  if (from.some((x, i) => x !== memo.from[i])) {
    const there = new Set(state.expenses.filter((e) => !e.hidden).map((e) => e.id));
    memo = { from, value: unreadThreads(state.comments, { seen: known, me: me()?.id, exists: (id) => there.has(id) }) };
  }
  return memo.value;
}
export function markRead(expense) {
  const fresh = unread().find((t) => t.expense === expense);
  if (!fresh) return;
  const there = new Set(state.comments.map((c) => c.id));
  // Aufräumen nur mit frischen Daten, sonst fehlt vielleicht noch etwas und käme später als neu zurück
  keep(new Set([...seen, ...fresh.list.map((c) => c.id)].filter((id) => !state.backend.store.isFresh() || there.has(id))));
  changed();
}

/* ---------- Schreiben ---------- */
/** @returns {Promise<boolean>} false: nicht gesichert, der Text soll stehen bleiben */
export async function writeMessage(expense, text) {
  const by = me()?.id;
  if (!by) return false;
  const doc = { expense: expense.id, by, text: text.slice(0, MAX_TEXT), createdAt: new Date().toISOString() };
  if (!(await save('comments', newId('comments'), doc))) return false;
  const author = state.members.find((m) => m.userId && m.userId === expense.createdBy)?.id;
  const people = new Set([...audience(expense, threadOf(state.comments, expense.id), by), author]);
  send('entries', state.members.filter((m) => m.userId && m.userId !== state.uid && people.has(m.id))
    .map((m) => ({ user_id: m.userId, title: `${me().name} zu „${expense.title}“`, body: doc.text })));
  return true;
}
export const deleteMessage = (id) => remove('comments', id);
