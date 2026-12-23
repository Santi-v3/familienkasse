/**
 * Rechenlogik der Familienkasse.
 *
 * Alle Beträge sind ganze Cent (Integer), damit keine Rundungsfehler durch
 * Gleitkommazahlen entstehen. Die Funktionen hier sind "pur": Sie lesen nur
 * ihre Argumente und haben keine Seiteneffekte – deshalb lassen sie sich
 * einfach testen (siehe tests/money.test.js).
 */

/**
 * Rundet Bruchteil-Cent-Beträge so auf ganze Cent, dass die Summe exakt
 * `total` ergibt (Verfahren des größten Rests / Hare-Niemeyer).
 * @param {Record<string, number>} raw  Beträge in Cent, evtl. mit Nachkommastellen
 * @param {number} total               gewünschte Summe in ganzen Cent
 * @returns {Record<string, number>}
 */
export function roundToTotal(raw, total) {
  const ids = Object.keys(raw);
  const out = {};
  let used = 0;
  for (const id of ids) {
    out[id] = Math.floor(raw[id] + 1e-9);
    used += out[id];
  }
  const byRemainder = [...ids].sort(
    (a, b) => (raw[b] - Math.floor(raw[b])) - (raw[a] - Math.floor(raw[a])),
  );
  for (let i = 0; used < total && byRemainder.length; i = (i + 1) % byRemainder.length) {
    out[byRemainder[i]] += 1;
    used += 1;
  }
  return out;
}

/**
 * Verteilt `total` Cent im Verhältnis der Gewichte.
 * @param {number} total
 * @param {Record<string, number>} weights  nur Gewichte > 0 zählen
 * @returns {Record<string, number> | null}  null, wenn kein Gewicht > 0 ist
 */
export function allocate(total, weights) {
  const ids = Object.keys(weights).filter((id) => weights[id] > 0);
  const sum = ids.reduce((s, id) => s + weights[id], 0);
  if (!ids.length || !sum) return null;
  const raw = Object.fromEntries(ids.map((id) => [id, (total * weights[id]) / sum]));
  return roundToTotal(raw, total);
}

/** Aufteilungsarten, die die App kennt. */
export const MODES = /** @type {const} */ (['equal', 'shares', 'items', 'exact', 'percent']);

/**
 * Berechnet die Anteile einer Ausgabe für die Modi equal, shares, exact, percent.
 * @param {number} total  Gesamtbetrag in Cent
 * @param {string} mode
 * @param {Record<string, number>} parts  je Person: Gewicht, Cent oder Prozent
 * @returns {{ shares?: Record<string, number>, error?: string }}
 */
export function splitExpense(total, mode, parts) {
  if (!(total > 0)) return { error: 'Bitte einen Betrag eingeben.' };
  const ids = Object.keys(parts);
  if (!ids.length) return { error: 'Wähle mindestens eine Person aus.' };

  switch (mode) {
    case 'equal':
      return { shares: allocate(total, Object.fromEntries(ids.map((id) => [id, 1]))) };

    case 'shares': {
      if (ids.some((id) => !(parts[id] >= 0))) return { error: 'Anteile müssen Zahlen sein.' };
      const shares = allocate(total, parts);
      return shares ? { shares } : { error: 'Mindestens eine Person braucht einen Anteil.' };
    }

    case 'exact': {
      if (ids.some((id) => !(parts[id] >= 0))) return { error: 'Bitte gültige Beträge eingeben.' };
      const sum = ids.reduce((s, id) => s + parts[id], 0);
      const diff = total - sum;
      if (diff > 0) return { error: `Es fehlen noch ${formatCents(diff)}.` };
      if (diff < 0) return { error: `${formatCents(-diff)} zu viel verteilt.` };
      return { shares: { ...parts } };
    }

    case 'percent': {
      if (ids.some((id) => !(parts[id] >= 0))) return { error: 'Bitte gültige Prozentwerte eingeben.' };
      const sum = ids.reduce((s, id) => s + parts[id], 0);
      if (Math.abs(sum - 100) > 0.01) return { error: `Zusammen ${String(round2(sum)).replace('.', ',')} % statt 100 %.` };
      return { shares: allocate(total, parts) };
    }

    default:
      return { error: 'Unbekannte Aufteilung.' };
  }
}

/** Summe aller Artikel in Cent. Auch ausgeschaltete zählen mit: Bezahlt wurden sie ja. */
export const sumItems = (items) => items.reduce((sum, i) => sum + (i.price || 0), 0);

/**
 * Teilt eine Ausgabe Artikel für Artikel auf.
 *
 * - Jeder Artikel wird auf die bei ihm ausgewählten Personen verteilt
 *   (leere Auswahl = alle beteiligten Personen), gewichtet nach ihren Anteilen.
 * - Ausgeschlossene Artikel (`on: false`) trägt der Zahler selbst.
 * - Eine Differenz zwischen Artikelsumme und Gesamtbetrag (Rabatt, Pfand,
 *   nicht erkannte Zeile) wird im Verhältnis der Artikelanteile verteilt.
 * Gerundet wird erst ganz am Ende, damit die Summe centgenau stimmt.
 *
 * @param {number} total
 * @param {{ price: number, on: boolean, who: string[] }[]} items
 * @param {Record<string, number>} weights  Anteil je beteiligter Person
 * @param {string} payer
 */
export function splitByItems(total, items, weights, payer) {
  if (!(total > 0)) return { error: 'Bitte einen Betrag eingeben.' };
  const people = Object.keys(weights).filter((id) => weights[id] > 0);
  if (!people.length) return { error: 'Wähle mindestens eine Person aus.' };
  if (!items.length) return { error: 'Füge Artikel hinzu oder scanne einen Bon.' };

  const raw = {};
  const add = (id, cents) => { raw[id] = (raw[id] || 0) + cents; };
  let itemSum = 0;

  for (const item of items) {
    if (!item.price) continue;
    itemSum += item.price;
    if (!item.on) { add(payer, item.price); continue; }
    let sharing = item.who.filter((id) => people.includes(id));
    if (!sharing.length) sharing = people;
    const w = sharing.reduce((s, id) => s + weights[id], 0);
    for (const id of sharing) add(id, (item.price * weights[id]) / w);
  }

  const diff = total - itemSum;
  if (diff) {
    const positive = Object.fromEntries(Object.entries(raw).filter(([, v]) => v > 0));
    const base = Object.keys(positive).length ? positive : Object.fromEntries(people.map((id) => [id, weights[id]]));
    const baseSum = Object.values(base).reduce((s, v) => s + v, 0);
    for (const id in base) add(id, (diff * base[id]) / baseSum);
  }

  const shares = roundToTotal(raw, total);
  for (const id in shares) if (!shares[id]) delete shares[id];
  if (Object.values(shares).some((v) => v < 0)) {
    return { error: 'Ein Anteil wäre negativ – bitte Artikel und Betrag prüfen.', itemSum, diff };
  }
  return { shares, itemSum, diff };
}

/**
 * Kontostand je Person: positiv = bekommt Geld, negativ = schuldet Geld.
 * @param {{ paidBy: string, amount: number, shares: Record<string, number> }[]} expenses
 * @param {{ from: string, to: string, amount: number }[]} payments
 * @param {string[]} memberIds  Personen, die immer auftauchen sollen
 */
export function balances(expenses, payments, memberIds = []) {
  const net = Object.fromEntries(memberIds.map((id) => [id, 0]));
  for (const e of expenses) {
    net[e.paidBy] = (net[e.paidBy] || 0) + e.amount;
    for (const [id, cents] of Object.entries(e.shares || {})) net[id] = (net[id] || 0) - cents;
  }
  for (const p of payments) {
    net[p.from] = (net[p.from] || 0) + p.amount;
    net[p.to] = (net[p.to] || 0) - p.amount;
  }
  return net;
}

/**
 * Direkte Schulden: Jeder zahlt an die Person, die für ihn ausgelegt hat.
 * Gegenseitige Schulden zweier Personen werden verrechnet, sonst nichts umverteilt.
 * @returns {{ from: string, to: string, amount: number }[]}
 */
export function directDebts(expenses, payments) {
  const pairs = new Map(); // "a|b" mit a < b: positiv heißt, a schuldet b
  const owe = (from, to, cents) => {
    if (from === to || !cents) return;
    const key = from < to ? `${from}|${to}` : `${to}|${from}`;
    pairs.set(key, (pairs.get(key) || 0) + (from < to ? cents : -cents));
  };
  for (const e of expenses) for (const [id, cents] of Object.entries(e.shares || {})) owe(id, e.paidBy, cents);
  for (const p of payments) owe(p.to, p.from, p.amount);
  return [...pairs].filter(([, v]) => v).map(([key, v]) => {
    const [a, b] = key.split('|');
    return v > 0 ? { from: a, to: b, amount: v } : { from: b, to: a, amount: -v };
  }).sort((x, y) => y.amount - x.amount);
}

/**
 * Schlägt möglichst wenige Ausgleichszahlungen vor (Greedy: größter Schuldner
 * zahlt an größten Gläubiger). Für Familiengrößen ist das optimal genug.
 * @param {Record<string, number>} net  Ergebnis von balances()
 * @returns {{ from: string, to: string, amount: number }[]}
 */
export function settleUp(net) {
  const debtors = [];
  const creditors = [];
  for (const [id, v] of Object.entries(net)) {
    if (v < 0) debtors.push([id, -v]);
    else if (v > 0) creditors.push([id, v]);
  }
  debtors.sort((a, b) => b[1] - a[1]);
  creditors.sort((a, b) => b[1] - a[1]);

  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i][1], creditors[j][1]);
    if (amount > 0) transfers.push({ from: debtors[i][0], to: creditors[j][0], amount });
    debtors[i][1] -= amount;
    creditors[j][1] -= amount;
    if (!debtors[i][1]) i += 1;
    if (!creditors[j][1]) j += 1;
  }
  return transfers;
}

/* ---------- Monatsabrechnung einer Person ---------- */

/**
 * Wirkung eines Eintrags auf den Stand einer Person (positiv = bekommt mehr).
 * Ausgaben: ausgelegt minus eigener Anteil. Geldbewegungen: wer Geld abgibt
 * (oder wem das eingegangene Geld gehört), bekommt den Betrag gutgeschrieben.
 */
export function effectOn(entry, person) {
  if (entry.shares) return (entry.paidBy === person ? entry.amount : 0) - (entry.shares[person] || 0);
  return (entry.from === person ? entry.amount : 0) - (entry.to === person ? entry.amount : 0);
}

/** Tag, zu dem ein Eintrag zählt. Zahlungen aus einer Abrechnung zählen zu deren Zeitraum (siehe settle.js). */
export const countsOn = (x) => x.settles || x.date;

/**
 * Erklärt den Stand einer Person für einen Monat:
 * Stand am Anfang + ausgelegt − eigener Anteil ± Geldbewegungen = Stand am Ende.
 * @param {string} ym  JJJJ-MM
 */
export function statement(expenses, payments, person, ym) {
  const sumEffects = (list) => list.reduce((s, x) => s + effectOn(x, person), 0);
  const all = [...expenses, ...payments];
  const inMonth = (x) => countsOn(x).slice(0, 7) === ym;
  const mine = expenses.filter((e) => inMonth(e) && (e.paidBy === person || e.shares?.[person]));
  const moves = payments.filter((p) => inMonth(p) && (p.from === person || p.to === person));
  const opening = sumEffects(all.filter((x) => countsOn(x).slice(0, 7) < ym));
  const paid = mine.reduce((s, e) => s + (e.paidBy === person ? e.amount : 0), 0);
  const share = mine.reduce((s, e) => s + (e.shares?.[person] || 0), 0);
  return { opening, paid, share, expenses: mine, moves, closing: opening + paid - share + sumEffects(moves) };
}

/* ---------- kleine Helfer ---------- */

const round2 = (n) => Math.round(n * 100) / 100;
const CENTS = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const formatCents = (c) => CENTS.format((c || 0) / 100);
