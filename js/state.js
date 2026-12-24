/* Zentraler Zustand der App und abgeleitete Werte. */
import { MEMBER_COLORS, store } from './util.js';
import { balances } from './money.js';
import { openIn } from './settle.js';
import { peopleIn } from './series.js';

export const state = {
  invites: [], // Einladungen in andere Gruppen, noch nicht angenommen
  deleted: [], // zuletzt gelöschte Gruppen, die sich noch zurückholen lassen
  members: [],
  groups: [],             // Anlässe wie „Urlaub 2027“ (heißen in der Datenbank groups)
  expenses: [],           // roh aus der Datenbank, inkl. verborgener Vorlagen
  payments: [],           // Geldübergaben und Geldeingänge
  comments: [],           // Nachrichten zu Ausgaben, siehe thread.js
  loaded: new Set(),
  backend: null,          // Schnittstelle aus backend.js
  uid: null,
  email: '',
  isAdmin: false,         // blendet nur das Dashboard ein; die Zahlen schützt die Datenbank
  household: null,        // die geöffnete Gruppe
  view: 'uebersicht',
  filter: { q: '', kind: '', people: [], group: '', month: '', range: false, from: '', to: '' }, // range: von–bis statt Monat
  stats: { period: 'month', at: '', people: [], group: '', from: '', to: '' }, // people leer: alle
};

/* ---------- Einstellungen dieses Geräts ---------- */
const PREFS = 'fk-prefs';
const DEFAULTS = { theme: 'auto', suggest: false, reports: true, einstein: true, ai: true, sound: true, push: { entries: true, changes: true, reminders: true } };
export const prefs = { ...DEFAULTS, ...JSON.parse(store.get(PREFS) || '{}') };
export function setPref(key, value) { prefs[key] = value; store.set(PREFS, JSON.stringify(prefs)); changed(); }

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
/** „Mama und Papa“, „Mama, Papa und Emil“ */
export const namesOf = (ids) => (ids.length < 2 ? ids.map(memberName).join('') : `${ids.slice(0, -1).map(memberName).join(', ')} und ${memberName(ids[ids.length - 1])}`);
export function memberColor(id) {
  const c = member(id)?.color;
  if (/^#[0-9a-f]{3,8}$/i.test(c || '')) return c;
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return MEMBER_COLORS[h % MEMBER_COLORS.length];
}
/** Personen in einem Eintrag, die nicht mehr dabei sind. */
export const leftIn = (x) => peopleIn(x).filter((id) => !member(id) || member(id).archived);
export const activeMembers = () => state.members
  .filter((m) => !m.archived)
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.name).localeCompare(b.name));
export const me = () => (state.uid ? state.members.find((m) => m.userId === state.uid) : null);
/** Hat diese Person ein eigenes Konto? Kinder z. B. können ohne Konto dabei sein. */
export const hasAccount = (m) => Boolean(m?.userId);
export const isOwner = () => state.household?.created_by === state.uid;
export const groupName = (id) => state.groups.find((g) => g.id === id)?.name || '';

/* ---------- Einträge ---------- */
const isValid = (x) => !x.hidden && x.amount > 0 && /^\d{4}-\d\d-\d\d$/.test(x.date || '');
export const expenses = () => state.expenses.filter(isValid);
export const payments = () => state.payments.filter(isValid);
export const isIncome = (p) => p.kind === 'income';
/** Übliche Anteile einer Person (Tab Gruppe), z. B. 2 für Mama, die für ein Kind mitzahlt. Gilt für neue Ausgaben. */
export const usualShare = (id) => { const n = state.household?.settings?.weights?.[id]; return Number.isInteger(n) && n > 0 && n < 10 ? n : 1; };
export const byNewest = (a, b) => b.date.localeCompare(a.date) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
/** Ausgaben und Geldbewegungen zusammen, neueste zuerst; `type` ist 'expense' oder 'payment'. */
export const allEntries = () => [
  ...expenses().map((e) => ({ ...e, type: 'expense' })),
  ...payments().map((p) => ({ ...p, type: 'payment' })),
].sort(byNewest);

/* Der Kontostand rechnet immer über ALLE Einträge. Würde er nach Anlass
   gefiltert, blieben nach einem Ausgleich scheinbar Schulden stehen. */
export const currentBalances = () => balances(expenses(), payments(), activeMembers().map((m) => m.id));
/** Offene Zahlungen: direkt von Person zu Person, oder zusammengefasst (Einstellung der Gruppe). */
export const currentTransfers = () => openIn(expenses(), payments(), { simplify: Boolean(state.household?.settings?.simplify) }).transfers;
