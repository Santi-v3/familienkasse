/* Speichern, Ändern, Löschen – mit verständlichen Fehlermeldungen. */
import { state, changed } from './state.js';
import { isOffline } from './store.js';
import { toast } from './ui.js';

export function errorText(e) {
  console.error(e);
  const m = String(e?.message || '');
  if (isOffline(e)) return 'Keine Internetverbindung. Bitte später noch einmal versuchen.';
  if (e?.code === '42501' || /row-level security|permission/i.test(m)) return 'Das darfst du hier nicht ändern.';
  if (/quota|exceed|too large|payload/i.test(m)) return 'Der Speicher ist voll oder die Datei ist zu groß.';
  return 'Speichern hat nicht geklappt. Bitte noch einmal versuchen.';
}

const ref = (col, id) => state.backend.store.doc(`${col}/${id}`);
export const newId = (col) => state.backend.store.collection(col).doc().id;

export async function save(col, id, doc) {
  try { await ref(col, id).set(doc); return true; } catch (e) { toast(errorText(e)); return false; }
}
/** Legt etwas an, ohne je etwas zu überschreiben: Gibt es die Kennung schon, bleibt alles, wie es ist. */
export async function create(col, id, doc) {
  try { await ref(col, id).create(doc); return true; } catch (e) { toast(errorText(e)); return false; }
}
/** Einstellungen der ganzen Gruppe. Liest vorher den neuesten Stand, damit nichts von anderen Geräten verloren geht. */
export async function saveSettings(fields) {
  try {
    const now = await state.backend.readHousehold();
    state.household = await state.backend.updateHousehold({ settings: { ...(now || state.household).settings, ...fields } });
    return true;
  } catch (e) { toast(errorText(e)); return false; } finally { changed(); }
}
export async function patch(col, id, fields) {
  try { await ref(col, id).update(fields); return true; } catch (e) { toast(errorText(e)); return false; }
}
export async function remove(col, id) {
  try { await ref(col, id).delete(); return true; } catch (e) { toast(errorText(e)); return false; }
}

/* ---------- mehrere Änderungen auf einmal (Daueraufträge) ---------- */
let batching = false;
export const isBatching = () => batching;

/**
 * Schreibt eine Änderungsliste aus series.js. Bricht beim ersten Fehler ab.
 * @param {{ id: string, doc: object|null }[]} changes
 * @returns {Promise<false | (() => Promise<boolean>)>}  bei Erfolg eine Rückgängig-Funktion
 */
export async function applyChanges(col, changes) {
  const before = changes.map(({ id }) => {
    const old = state[col].find((x) => x.id === id);
    if (!old) return { id, doc: null };
    const { id: _id, ...doc } = old;
    return { id, doc };
  });
  batching = true; // solange nichts automatisch nachtragen
  try {
    for (const { id, doc } of changes) if (!(await (doc ? save(col, id, doc) : remove(col, id)))) return false;
  } finally { batching = false; }
  return async () => Boolean(await applyChanges(col, before));
}

/** Legt einen Eintrag nur an, wenn es ihn noch nicht gibt (überschreibt nie). */
export async function createIfMissing(col, id, doc) {
  try { await ref(col, id).create(doc); } catch (e) { console.error(e); } // nächster Start versucht es erneut
}

/* ---------- Fotos ---------- */

/** Verkleinert ein Foto (spart Speicher und Datenvolumen). */
export async function shrinkImage(file, maxSide = 1600, quality = 0.82) {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    return (await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality))) || file;
  } catch {
    return file; // z. B. Format, das der Browser nicht lesen kann
  }
}
/** @param {boolean} [profile]  Profilfoto des Kontos statt Beleg der Gruppe */
export async function uploadPhoto(blob, profile) {
  try { return (await state.backend.assets.upload(blob, profile)).id; } catch (e) { toast(/exceed|quota|large/i.test(e?.message || '') ? 'Speicher für Fotos ist voll oder das Foto ist zu groß.' : 'Foto konnte nicht hochgeladen werden.'); return null; }
}
export const deletePhoto = (id) => state.backend.assets.delete(id).catch(() => {});
