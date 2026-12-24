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
