/* Gespräch mit der KI hinter Einsteins Chat. Pures Modul: `send` schickt die Nachrichten an den Server.
   Die KI fragt mit den Werkzeugen aus lookup.js nach, was sie braucht. Danach wird geprüft,
   ob jeder Betrag in der Antwort wirklich aus der Kasse stammt. */
import { TOOLS, briefing, lookup } from './lookup.js';

const ROUNDS = 5; // so oft darf die KI höchstens antworten oder nachschlagen
const MEMORY = 8; // so viele frühere Nachrichten gehen mit, für Rückfragen wie „und im Oktober?“

/** Alle Eurobeträge in einem Text, in Cent. */
export function amountsIn(text) {
  const found = [];
  for (const [, n] of String(text).matchAll(/(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:€|Euro\b|EUR\b)/gi)) {
    const clean = /,\d{1,2}$|\.\d{3}/.test(n) ? n.replace(/\./g, '').replace(',', '.') : n;
    found.push(Math.round(Number(clean) * 100));
  }
  return found;
}
/**
 * Beträge, die weder in den Quellen stehen noch der Unterschied zwischen zweien daraus sind. Gerundete ganze Euro sind in Ordnung.
 * Selbst gebildete Summen gelten nicht: Die KI zählt sonst Dinge zusammen, die nicht zusammengehören.
 */
export function strayAmounts(text, sources) {
  const known = [...new Set(sources.flatMap(amountsIn))];
  const set = new Set(known);
  return [...new Set(amountsIn(text))].filter((c) => c && !set.has(c)
    && !(c % 100 === 0 && known.some((k) => Math.abs(k - c) < 100))
    && !known.some((k) => set.has(c + k)));
}

/** Entfernt Formatierung, die der Chat nicht zeigt, und ergänzt das Satzzeichen nach einem „Miau“. */
export const tidy = (text) => String(text ?? '')
  .replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\*\*|__|`/g, '').replace(/^#+\s*/gm, '').replace(/^\s*[*•-]\s+/gm, '– ').replace(/[   ]/g, ' ').replace(/\u2011/g, '-').replace(/ +$/gm, '').replace(/\n{3,}/g, '\n\n').trim()
  .replace(/^(Miau|Mrrr|Schnurr)(?=\s+[A-ZÄÖÜ\d])/, '$1!').replace(/\b(Miau|Mrrr|Schnurr)$/, '$1.');

/**
 * @param {{ question: string, history: { role: 'user'|'assistant', content: string }[], book: import('./lookup.js').Book,
 *           send: (body: object) => Promise<{ message?: object, error?: string }> }} o
 * @returns {Promise<{ text?: string, unsure?: number[], error?: string }>}  unsure: Beträge, die nicht aus der Kasse stammen
 */
export async function converse({ question, history, book, send }) {
  const facts = briefing(book);
  const messages = [...history.slice(-MEMORY).map(({ role, content }) => ({ role, content })), { role: 'user', content: question }];
  const sources = [facts, ...messages.map((m) => m.content)];
  let checked = false;
  for (let round = 1; round <= ROUNDS; round += 1) {
    const { message, error } = await send({ facts, messages, tools: round < ROUNDS ? TOOLS : [] });
    if (error) return { error };
    const calls = (message?.tool_calls || []).slice(0, 4).filter((c) => c.function?.name);
    if (calls.length) {
      messages.push({ role: 'assistant', content: message.content || '', tool_calls: calls });
      for (const c of calls) {
        const content = lookup(book, c.function.name, c.function.arguments);
        sources.push(content);
        messages.push({ role: 'tool', tool_call_id: c.id, content });
      }
      continue;
    }
    const text = tidy(message?.content);
    if (!text) return { error: 'leer' };
    const unsure = strayAmounts(text, sources);
    if (!unsure.length || checked || round >= ROUNDS - 1) return { text, unsure };
    checked = true;
    messages.push({ role: 'assistant', content: text }, { role: 'user', content: 'Prüfung der App: Mindestens ein Betrag in deiner Antwort steht nicht in den Daten. Schlag nach und beantworte die Frage noch einmal, nur mit Beträgen aus den Daten. Erwähne diese Prüfung nicht.' });
  }
  return { error: 'leer' };
}
