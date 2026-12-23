/**
 * Daueraufträge: Ausgaben und Geldeingänge, die sich jeden Monat wiederholen.
 *
 * Der erste Eintrag ist zugleich die Vorlage (`repeat: 'monthly'`). Jede
 * Wiederholung hat die feste ID `<Vorlage>~<JJJJ-MM>`, darum kann ein zweites
 * Gerät sie gefahrlos noch einmal anlegen. Zusatzfelder der Vorlage:
 *   start     Monat der Vorlage (bleibt, auch wenn ihr Datum geändert wird)
 *   until     letzter Monat, nach dem nichts mehr eingetragen wird
 *   skip      einzeln gelöschte Monate
 *   versions  spätere Änderungen: ab Monat `from` gelten `fields` und `day`
 *   hidden    die Vorlage selbst wurde gelöscht, die Serie läuft weiter
 *
 * Alle Funktionen sind pur: Sie liefern Änderungslisten [{ id, doc }] zurück,
 * `doc: null` heißt löschen. Geschrieben wird in data.js.
 */

const pad = (n) => String(n).padStart(2, '0');
export const monthOf = (date) => date.slice(0, 7);
export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${String(Math.floor(total / 12)).padStart(4, '0')}-${pad((total % 12) + 1)}`;
}
const daysInMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
/** Tag im Monat, bei kürzeren Monaten der letzte Tag. */
export const dateIn = (ym, day) => `${ym}-${pad(Math.min(day, daysInMonth(ym)))}`;
const dayOf = (date) => Number(date.slice(8, 10));

/** Höchstens so viele Monate rückwirkend nachtragen. */
export const MAX_BACKFILL_MONTHS = 24;

/** Felder, die zu genau einem Eintrag gehören und nicht in die nächsten Monate wandern. */
const OWN_FIELDS = new Set(['id', 'date', 'photos', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy',
  'repeat', 'start', 'until', 'skip', 'versions', 'hidden', 'fromRepeat']);
export const contentOf = (entry) => Object.fromEntries(Object.entries(entry).filter(([k]) => !OWN_FIELDS.has(k)));
const withoutId = ({ id: _id, ...doc }) => doc;

export const templateOf = (list, entry) => (entry.fromRepeat ? list.find((x) => x.id === entry.fromRepeat) : entry.repeat === 'monthly' ? entry : null);
/** Kommen nach dem Monat `ym` noch weitere Einträge? */
export const isRunning = (template, ym) => Boolean(template && (!template.until || template.until > ym));
/** Monat, für den der Eintrag in der Serie steht – unabhängig von einem später geänderten Datum. */
export const seriesMonth = (entry) => (entry.fromRepeat ? entry.id.slice(-7) : entry.start || monthOf(entry.date));
export const templates = (list) => list.filter((x) => x.repeat === 'monthly' && !x.fromRepeat && x.date);

/** Was im Monat `ym` gelten soll: die Vorlage oder ihre letzte Änderung bis dahin. */
export function planFor(template, ym) {
  const v = (template.versions || []).filter((x) => x.from <= ym).sort((a, b) => a.from.localeCompare(b.from)).pop();
  return v ? { fields: v.fields, day: v.day } : { fields: contentOf(template), day: dayOf(template.date) };
}

/** Laufende Serien mit dem, was ab dem Monat `ym` + 1 gilt. @returns {{ t: object, fields: object, day: number }[]} */
export const upcoming = (list, ym) => templates(list).filter((t) => isRunning(t, ym)).map((t) => ({ t, ...planFor(t, addMonths(ym, 1)) }));
/** Alle Personen, mit denen ein Eintrag rechnet. */
export const peopleIn = (x) => [...new Set([x.paidBy, x.from, x.to, ...Object.keys(x.shares || {}).filter((id) => x.shares[id])].filter(Boolean))];

/** Fehlende Wiederholungen bis heute. */
export function dueRecurrences(list, today) {
  const existing = new Set(list.map((x) => x.id));
  const current = monthOf(today);
  const earliest = addMonths(current, -MAX_BACKFILL_MONTHS);
  const result = [];
  for (const t of templates(list)) {
    const skip = new Set(t.skip || []);
    const last = t.until && t.until < current ? t.until : current;
    for (let m = addMonths(seriesMonth(t), 1); m <= last; m = addMonths(m, 1)) {
      const id = `${t.id}~${m}`;
      if (m < earliest || skip.has(m) || existing.has(id)) continue;
      const { fields, day } = planFor(t, m);
      const date = dateIn(m, day);
      if (date > today) continue;
      const stamp = `${date}T06:00:00.000Z`;
      result.push({ id, doc: { ...fields, date, photos: [], fromRepeat: t.id, createdAt: stamp, updatedAt: stamp, createdBy: '', updatedBy: '' } });
    }
  }
  return result;
}

const laterThan = (list, templateId, ym) => list.filter((x) => x.fromRepeat === templateId && seriesMonth(x) > ym);

/**
 * Eintrag einer Serie ändern.
 * @param {'one'|'future'} scope  nur dieser Monat oder dieser und alle künftigen
 */
export function planEdit(list, id, doc, scope) {
  const entry = list.find((x) => x.id === id);
  const t = templateOf(list, entry);
  const m = seriesMonth(entry);
  const isTemplate = t.id === id;
  let versions = t.versions || [];
  if (scope === 'future') versions = [...versions.filter((v) => v.from < m), { from: m, fields: contentOf(doc), day: dayOf(doc.date) }];
  else if (isTemplate) {
    // Künftige Monate sollen beim alten Inhalt bleiben
    const next = addMonths(m, 1);
    if (!versions.some((v) => v.from === next)) versions = [...versions, { from: next, ...planFor(t, next) }];
  }
  const series = { repeat: 'monthly', start: seriesMonth(t), versions, skip: t.skip || [], ...(t.until ? { until: t.until } : {}) };
  const changes = isTemplate
    ? [{ id, doc: { ...doc, ...series } }]
    : [{ id: t.id, doc: { ...withoutId(t), ...series } }, { id, doc: { ...doc, fromRepeat: t.id } }];
  if (scope === 'future') {
    for (const x of laterThan(list, t.id, m)) {
      changes.push({ id: x.id, doc: { ...withoutId(x), ...contentOf(doc), date: dateIn(seriesMonth(x), dayOf(doc.date)) } });
    }
  }
  return changes;
}

/** Eintrag einer Serie löschen: nur diesen Monat, oder ihn und alle künftigen. */
export function planDelete(list, id, scope) {
  const entry = list.find((x) => x.id === id);
  const t = templateOf(list, entry);
  const m = seriesMonth(entry);
  const tDoc = withoutId(t);
  if (scope === 'one') {
    return t.id === id
      ? [{ id, doc: { ...tDoc, start: m, hidden: true } }]
      : [{ id: t.id, doc: { ...tDoc, skip: [...new Set([...(t.skip || []), m])] } }, { id, doc: null }];
  }
  const removed = laterThan(list, t.id, m).map((x) => ({ id: x.id, doc: null }));
  return t.id === id
    ? [{ id, doc: null }, ...removed]
    : [{ id: t.id, doc: { ...tDoc, until: addMonths(m, -1) } }, { id, doc: null }, ...removed];
}

/** Dauerauftrag beenden: Vorhandenes bleibt, es kommt nichts Neues mehr. */
export function planEnd(list, templateId) {
  const t = list.find((x) => x.id === templateId);
  const months = [seriesMonth(t), ...laterThan(list, t.id, '').map(seriesMonth)].sort();
  return [{ id: t.id, doc: { ...withoutId(t), until: months[months.length - 1] } }];
}
