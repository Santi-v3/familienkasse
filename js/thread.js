/* Nachrichten zu einer Ausgabe: sortieren, Ungelesenes finden, wem man Bescheid sagt. Pures Modul.
   Jede Nachricht ist ein eigenes Dokument { expense, by, text, createdAt } in der Sammlung `comments`.
   Stünden sie in der Ausgabe selbst, würden sich zwei gegenseitig überschreiben, die gleichzeitig schreiben. */
import { peopleIn } from './series.js';

export const MAX_TEXT = 500;
const PAUSE = 10 * 60000;
const WEEK = 7 * 86400000;
const byTime = (a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || (a.id < b.id ? -1 : 1);
const isValid = (c) => typeof c.text === 'string' && Boolean(c.text && c.expense && c.by && c.createdAt);

/** Alle Nachrichten einer Ausgabe, älteste zuerst. */
export const threadOf = (comments, expense) => comments.filter((c) => c.expense === expense && isValid(c)).sort(byTime);

/**
 * Ungelesene Nachrichten der anderen, je Ausgabe zusammengefasst, neueste zuerst.
 * @param {{ seen: Set<string>, me?: string, exists: (expense: string) => boolean }} o  exists: Gibt es die Ausgabe noch?
 * @returns {{ expense: string, list: object[] }[]}
 */
export function unreadThreads(comments, { seen, me, exists }) {
  const open = new Map();
  for (const c of comments.filter((x) => isValid(x) && x.by !== me && !seen.has(x.id) && exists(x.expense)).sort(byTime)) {
    open.set(c.expense, [...(open.get(c.expense) || []), c]);
  }
  return [...open].map(([expense, list]) => ({ expense, list })).sort((a, b) => byTime(b.list.at(-1), a.list.at(-1)));
}

/**
 * Zum ersten Mal auf diesem Gerät: Was gilt als gelesen? Alles, was älter als eine Woche ist oder worauf man schon geantwortet hat.
 * Nicht einfach alles: Schreibt jemand, bevor die anderen die App öffnen, sollen sie es sehen.
 * @returns {string[]} Kennungen
 */
export const settled = (comments, me, now = Date.now()) => comments.filter((c) => now - Date.parse(c.createdAt) > WEEK
  || comments.some((x) => x.by === me && x.expense === c.expense && byTime(c, x) < 0)).map((c) => c.id);

/** Wer erfährt von einer neuen Nachricht? Wen die Ausgabe betrifft und wer schon mitgeschrieben hat, nur nicht man selbst. */
export const audience = (expense, thread, me) => [...new Set([...peopleIn(expense), ...thread.map((c) => c.by)])].filter((id) => id !== me);

/** Braucht diese Nachricht eine eigene Zeile mit Name und Uhrzeit? Nicht, wenn dieselbe Person gleich weiterschreibt. */
export const startsNew = (c, before) => !before || before.by !== c.by || Date.parse(c.createdAt) - Date.parse(before.createdAt) > PAUSE;
