/** Rät aus dem Titel die Kategorie: erst wie beim letzten Mal, sonst nach Stichwörtern. Ohne Treffer null. */
const WORDS = [
  ['haushalt', /sp[üu]lmittel|m[üu]llbeutel|m[üu]lls[äa]cke|klopapier|toilettenpapier|k[üu]chenrolle|waschmittel|weichsp[üu]ler|putzmittel|reiniger|staubsauger|gl[üu]hbirne|batterien|drogerie|\bdm\b|rossmann|haushalt|m[öo]bel|ikea|baumarkt/i],
  ['restaurant', /restaurant|essen gehen|d[öo]ner|lieferdienst|lieferando|mcdonald|burger king|caf[ée]\b|\beisdiele/i],
  ['mobilitaet', /tanken|benzin|diesel|parken|parkschein|werkstatt|bahn(ticket|karte)|fahrkarte/i],
  ['gesundheit', /apotheke|arzt|medikament/i],
  ['wohnen', /miete\b|strom\b|\bgas\b|internet|versicherung|nebenkosten/i],
  ['geschenke', /geschenk|weihnachtsbaum|christbaum|tannenbaum|adventskranz/i],
];

/** @param {{ title: string, cat: string, date: string }[]} expenses */
export function guessCategory(title, expenses) {
  const key = title.trim().toLowerCase();
  if (key.length < 2) return null;
  const same = expenses.filter((e) => e.title?.trim().toLowerCase() === key).sort((a, b) => b.date.localeCompare(a.date))[0];
  return same?.cat || WORDS.find(([, re]) => re.test(key))?.[0] || null;
}

/** Häufigste Titel der letzten Einträge als Vorschläge beim Tippen. */
export function commonTitles(expenses, max = 12) {
  const count = new Map();
  for (const e of [...expenses].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 200)) {
    const title = e.title?.trim(); if (!title) continue;
    const key = title.toLowerCase();
    const known = count.get(key);
    count.set(key, { title: known?.title || title, n: (known?.n || 0) + 1 });
  }
  return [...count.values()].sort((a, b) => b.n - a.n).slice(0, max).map((x) => x.title);
}
