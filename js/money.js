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

/* ---------- Daueraufträge ---------- */

const pad = (n) => String(n).padStart(2, '0');
export const monthOf = (date) => date.slice(0, 7);
export function addMonths(ym, n) {
  let [y, m] = ym.split('-').map(Number);
  m += n;
  while (m < 1) { m += 12; y -= 1; }
  while (m > 12) { m -= 12; y += 1; }
  return `${y}-${pad(m)}`;
}
const daysInMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };

/** Höchstens so viele Monate rückwirkend nachtragen. */
export const MAX_BACKFILL_MONTHS = 24;

/**
 * Ermittelt fehlende monatliche Wiederholungen von Daueraufträgen bis heute.
 * Die ID jeder Wiederholung ist `<Vorlage>~<JJJJ-MM>`. Weil die ID feststeht,
 * kann ein zweites Gerät denselben Eintrag gefahrlos noch einmal schreiben.
 *
 * @param {object[]} expenses  alle Ausgaben (mit id)
 * @param {string} today       JJJJ-MM-TT
 * @returns {{ id: string, doc: object }[]}
 */
export function dueRecurrences(expenses, today) {
  const existing = new Set(expenses.map((e) => e.id));
  const result = [];
  const current = monthOf(today);
  const earliest = addMonths(current, -MAX_BACKFILL_MONTHS);

  for (const t of expenses) {
    if (t.repeat !== 'monthly' || t.fromRepeat || !t.date) continue;
    const day = Number(t.date.slice(8, 10));
    const skip = new Set(t.skip || []);
    for (let m = addMonths(monthOf(t.date), 1); m <= current; m = addMonths(m, 1)) {
      if (m < earliest || skip.has(m)) continue;
      const date = `${m}-${pad(Math.min(day, daysInMonth(m)))}`;
      if (date > today) break;
      const id = `${t.id}~${m}`;
      if (existing.has(id)) continue;
      const { id: _id, repeat: _repeat, skip: _skip, createdAt: _created, updatedAt: _updated, ...rest } = t;
      result.push({ id, doc: { ...rest, date, fromRepeat: t.id, photos: [], createdAt: `${date}T06:00:00.000Z`, updatedAt: `${date}T06:00:00.000Z`, createdBy: '', updatedBy: '' } });
    }
  }
  return result;
}

/* ---------- kleine Helfer ---------- */

const round2 = (n) => Math.round(n * 100) / 100;
const CENTS = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const formatCents = (c) => CENTS.format((c || 0) / 100);
