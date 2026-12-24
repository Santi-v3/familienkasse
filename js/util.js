/* Kleine Helfer: DOM, Formatierung, Datum, Symbole. */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Text sicher in HTML einsetzen. Alle Daten aus der Datenbank laufen hier durch. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Zum Vergleichen: klein, ohne Akzente und Umlautpunkte. */
export const plain = (s) => String(s ?? '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '');

/* ---------- Geld ---------- */
const EUR = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const EUR0 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
export const eur = (cents) => EUR.format((cents || 0) / 100);
export const eurRound = (cents) => EUR0.format((cents || 0) / 100);
/** "12,50" → 1250; akzeptiert Komma und Punkt, auch als Tausenderpunkt ("1.200"). NaN bei ungültiger Eingabe. */
export function parseCents(input) {
  let s = String(input ?? '').trim().replace(/[€\s]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}
export const centsToInput = (c) => (c / 100).toFixed(2).replace('.', ',');
export const fmtNumber = (n) => String(Math.round(n * 100) / 100).replace('.', ',');

/* ---------- Datum (immer lokale Zeit, nie UTC) ---------- */
const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => isoDate(new Date());
export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
export const monthName = (ym) => MONTHS[Number(ym.slice(5, 7)) - 1];
export const monthLabel = (ym) => `${monthName(ym)} ${ym.slice(0, 4)}`;
export function dateLabel(iso) {
  if (!iso) return '';
  const t = today();
  const y = isoDate(new Date(Date.now() - 864e5));
  if (iso === t) return 'Heute';
  if (iso === y) return 'Gestern';
  const [yy, mm, dd] = iso.split('-');
  return `${Number(dd)}. ${MONTHS_SHORT[Number(mm) - 1]}${yy !== t.slice(0, 4) ? ' ' + yy : ''}`;
}
const year = (iso) => (iso.slice(0, 4) === today().slice(0, 4) ? '' : ` ${iso.slice(0, 4)}`);
/** „30. November“, in anderen Jahren mit Jahreszahl. */
export const dayMonth = (iso) => `${Number(iso.slice(8, 10))}. ${monthName(iso)}${year(iso)}`;
const shortDay = (iso) => `${Number(iso.slice(8, 10))}. ${MONTHS_SHORT[Number(iso.slice(5, 7)) - 1]}${year(iso)}`;
/** Ganze Monate mit Namen, sonst „3. Okt – 10. Nov“. `from` leer: alles bis `to`. */
export function periodName(from, to) {
  const wholeMonth = new Date(Number(to.slice(0, 4)), Number(to.slice(5, 7)), 0).getDate() === Number(to.slice(8, 10));
  if (wholeMonth && (!from || from === `${to.slice(0, 7)}-01`)) return monthLabel(to);
  return from ? `${shortDay(from)} – ${shortDay(to)}` : `bis ${shortDay(to)}`;
}
export const longDate = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/* ---------- Sonstiges ---------- */
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* privat-Modus */ } },
};
export const clone = (o) => JSON.parse(JSON.stringify(o));

/* ---------- Symbole (Linien-Stil, angelehnt an SF Symbols) ---------- */
const PATHS = {
  house: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1.2" fill="currentColor"/><circle cx="3.5" cy="12" r="1.2" fill="currentColor"/><circle cx="3.5" cy="18" r="1.2" fill="currentColor"/>',
  chart: '<path d="M4 20V11M10 20V5M16 20v-6M22 20H2"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.6 3.2-6 6.5-6s6 2.4 6.5 6"/><circle cx="17.5" cy="9" r="2.5"/><path d="M16 14.2c3 .2 5 2.5 5.5 5.8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  plusCircle: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
  chevron: '<path d="M2 2l6 6.5L2 15" />',
  chevronLeft: '<path d="M8 2 2 8.5 8 15"/>',
  chevronDown: '<path d="M2 4l5 5 5-5"/>',
  check: '<path d="M4 12.5l5 5L20 6.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/>',
  share: '<path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M7 11H5v10h14V11h-2"/>',
  addSquare: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M5.5 18.5l2.1-2.1M16.4 7.6l2.1-2.1"/>',
  inbox: '<path d="M12 3v9M8 8.5l4 4 4-4"/><path d="M4 13v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6h-5a3 3 0 0 1-6 0z"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4"/>',
  arrowUp: '<path d="M12 20V5M5.5 11.5 12 5l6.5 6.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5v.2"/>',
  arrows: '<path d="M4 8h15l-4-4M20 16H5l4 4"/>',
  note: '<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5"/>',
  photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/>',
  repeat: '<path d="M4 11V9a3 3 0 0 1 3-3h12l-3-3M20 13v2a3 3 0 0 1-3 3H5l3 3"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M14 9l2 2"/>',
  out: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
  download: '<path d="M12 3v12M7.5 10.5 12 15l4.5-4.5M5 20h14"/>',
  phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
  bubble: '<path d="M20.5 11.5c0 4.1-3.8 7.4-8.5 7.4-1.1 0-2.2-.2-3.2-.5L4 20.2l1.3-3.7a7 7 0 0 1-1.8-5c0-4.1 3.8-7.4 8.5-7.4s8.5 3.3 8.5 7.4z"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
  ellipsis: '<circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="12" r="1.5" fill="currentColor"/>',
  cart: '<path d="M3 4h2l2.4 11h10.2L20 7H6.2"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
  dots: '<circle cx="6" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="18" cy="12" r="1.6" fill="currentColor"/>',
};
export function icon(name, cls = '') {
  const viewBox = name === 'chevron' || name === 'chevronLeft' ? '0 0 10 17' : name === 'chevronDown' ? '0 0 14 13' : '0 0 24 24';
  const sw = name.startsWith('chevron') && name !== 'chevronDown' ? 2.4 : 1.9;
  return `<svg class="${cls}" viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || ''}</svg>`;
}
export const chevron = () => icon('chevron', 'chev');

/** Zeichen einer Ausgabe in Listen. */
export const cartIcon = () => `<span class="icon" style="background:#34c759">${icon('cart')}</span>`;

export const MEMBER_COLORS = ['#007aff', '#ff2d55', '#ff9500', '#34c759', '#af52de', '#5ac8fa', '#ffcc00', '#a2845e'];
