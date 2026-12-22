/* Zentraler Zustand der App und abgeleitete Werte. */
import { MEMBER_COLORS, store } from './util.js';
import { balances, settleUp } from './money.js';

export const state = {
  members: [],
  groups: [],
  expenses: [],
  payments: [],
  loaded: new Set(),
  backend: null,          // Schnittstelle aus backend.js
  uid: null,
  email: '',
  household: null,
  view: 'uebersicht',
  group: store.get('fk-group') || '',
  filter: { q: '', cat: '', person: '', month: '' },
  range: 'month',
};

/* ---------- Neuzeichnen bündeln ---------- */
const listeners = new Set();
let frame = 0;
export function onChange(fn) { listeners.add(fn); }
export function changed() {
  if (frame) return;
  frame = requestAnimationFrame(() => { frame = 0; listeners.forEach((fn) => fn()); });
}

/* ---------- Mitglieder ---------- */
export const member = (id) => state.members.find((m) => m.id === id);
export const memberName = (id) => member(id)?.name || 'Ehemaliges Mitglied';
export function memberColor(id) {
  const c = member(id)?.color;
  if (/^#[0-9a-f]{3,8}$/i.test(c || '')) return c;
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return MEMBER_COLORS[h % MEMBER_COLORS.length];
}
export const activeMembers = () => state.members
  .filter((m) => !m.archived)
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.name).localeCompare(b.name));
export const me = () => (state.uid ? state.members.find((m) => m.userId === state.uid) : null);

/* ---------- Gruppen und Filter ---------- */
export const groupName = (id) => state.groups.find((g) => g.id === id)?.name || '';
const inGroup = (x) => !state.group || x.group === state.group;
export const expenses = () => state.expenses.filter((e) => inGroup(e) && e.amount > 0 && e.date);
export const payments = () => state.payments.filter((p) => inGroup(p) && p.amount > 0 && p.date);
export const byNewest = (a, b) => (b.date || '').localeCompare(a.date || '') || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));

export function currentBalances() {
  return balances(expenses(), payments(), activeMembers().map((m) => m.id));
}
export const currentTransfers = () => settleUp(currentBalances());
export const monthTotal = (ym) => expenses().filter((e) => e.date.startsWith(ym)).reduce((s, e) => s + e.amount, 0);
export const isReady = () => ['members', 'groups', 'expenses', 'payments'].every((c) => state.loaded.has(c));
