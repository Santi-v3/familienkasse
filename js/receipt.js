/**
 * Liest erkannten Text eines deutschen Kassenbons aus – ohne KI, nur mit
 * Mustern: Händler, Datum, Summe, Artikel, Zahlungsart.
 * Die Texterkennung selbst (OCR) macht Tesseract.js im Browser.
 */

/** Bekannte Händler → Anzeigename und Kategorie. */
const CHAINS = [
  [/\brewe\b/i, 'REWE', 'lebensmittel'], [/e ?d ?e ?k ?a\b/i, 'EDEKA', 'lebensmittel'], [/\blidl\b/i, 'Lidl', 'lebensmittel'],
  [/\baldi\b/i, 'ALDI', 'lebensmittel'], [/\bnetto\b/i, 'Netto', 'lebensmittel'], [/\bpenny\b/i, 'PENNY', 'lebensmittel'],
  [/kaufland/i, 'Kaufland', 'lebensmittel'], [/\bglobus\b/i, 'Globus', 'lebensmittel'], [/\bnorma\b/i, 'NORMA', 'lebensmittel'],
  [/tegut/i, 'tegut', 'lebensmittel'], [/\bdenns\b|alnatura/i, 'Bio-Markt', 'lebensmittel'], [/b[äa]ckerei|backhaus/i, 'Bäckerei', 'lebensmittel'],
  [/\bdm[- ]?drogerie|\bdm\b/i, 'dm', 'haushalt'], [/ro[sß]{1,2}mann/i, 'Rossmann', 'haushalt'], [/m[üu]ller drogerie/i, 'Müller', 'haushalt'],
  [/\baral\b/i, 'Aral', 'mobilitaet'], [/\bshell\b/i, 'Shell', 'mobilitaet'], [/\besso\b/i, 'Esso', 'mobilitaet'], [/\bjet\b/i, 'JET', 'mobilitaet'],
  [/tankstelle|diesel|super e10/i, 'Tankstelle', 'mobilitaet'], [/deutsche bahn|db fernverkehr/i, 'Deutsche Bahn', 'mobilitaet'],
  [/ikea/i, 'IKEA', 'haushalt'], [/\bobi\b/i, 'OBI', 'haushalt'], [/bauhaus/i, 'BAUHAUS', 'haushalt'], [/hornbach/i, 'Hornbach', 'haushalt'],
  [/\btoom\b/i, 'toom', 'haushalt'], [/media ?markt/i, 'MediaMarkt', 'haushalt'], [/\bsaturn\b/i, 'Saturn', 'haushalt'], [/\btedi\b/i, 'TEDi', 'haushalt'],
  [/apotheke/i, 'Apotheke', 'gesundheit'],
  [/mc ?donald/i, "McDonald's", 'restaurant'], [/burger king/i, 'Burger King', 'restaurant'],
  [/restaurant|pizzeria|ristorante|gastst[äa]tte|gasthaus|gasthof|\bcaf[eé]\b|imbiss|trinkgeld/i, '', 'restaurant'],
  [/kino|cinemaxx|\buci\b/i, 'Kino', 'freizeit'], [/thalia|hugendubel|buchhandlung/i, 'Buchhandlung', 'freizeit'],
  [/smyths|toys|spielwaren/i, 'Spielwaren', 'kinder'],
];

/** Preis am Zeilenende, z. B. "1,19 B", "12,50 €", "-0,25 A". Auch schlecht gelesen: "49, 02", "3/54 B", "1,878" (aus "1,87 B"). */
const PRICE = /(-\s?)?(?<![\d,.])(\d{1,3}(?:\.\d{3})+|\d{1,4})\s?[,./'’:]\s?(\d{2})(?:8|\s*(?:€|eur|euro))?\s*(?:[*]?\s*[a-d0-9]{0,2})?\s*[^\p{L}\p{N}]*$/iu;
/** Zeilen, die keine Artikel sind. */
const NOT_AN_ITEM = /(gegeben|r[üu]ckgeld|zur[üu]ck|mwst|\bust\b|netto(?!\s*markt)|steuer|brutto\s*\d|pfandr[üu]ck|punkte|payback|ersparnis|gespart|rabatt\s*gesamt|uhrzeit)/i;
/** Überschrift der Steuertabelle. Darin steht „Netto“, gemeint ist nicht der Laden. */
const TAX_TABLE = /(mwst|steuer|ust).*(netto|brutto)|netto.*(steuer|steu|brutto)|^\W*\w{0,2}\W*\d{1,2}([.,]\d+)?\s?%/i;
/** Menge und Einzelpreis unter einem Artikel, z. B. "2 Stk x 1,29" oder "0,820 kg x 2,99 EUR/kg". Der Gesamtpreis steht darüber. */
const isDetail = (line) => /^\W*\d/.test(line) && !/^\W*\d{1,2}\s*[x×]\s*\p{L}{3}/iu.test(line)
  && line.replace(/stk|stck|eur|kg|[^\p{L}]/giu, '').length < 4;
/** Schlüsselwörter für die Summe, in absteigender Zuverlässigkeit. */
const TOTAL_KEYS = [/zu\s*zahlen|zahlbetrag|endbetrag|endsumme/i, /\bsumme\b|gesamtbetrag|gesamt\b|\btotal\b/i];
const PAYMENT = /\b(ec|giro|karte|ec-karte|kartenzahlung|girocard|visa|mastercard|maestro|bar)\b/i;

const DATE_LINE = /\d{1,2}[./-]\d{1,2}[./-](20)?\d{2}|datum|uhr/i; // "17:50" ist dort kein Preis
const priceOf = (line) => {
  const m = line && !DATE_LINE.test(line) ? line.match(PRICE) : null;
  return m ? { cents: (Number(m[2].replace(/\./g, '')) * 100 + Number(m[3])) * (m[1] ? -1 : 1), at: m.index } : null;
};

function findShop(lines) {
  const head = lines.slice(0, 8).filter((l) => !priceOf(l) && !TAX_TABLE.test(l));
  const rest = lines.filter((l) => !TAX_TABLE.test(l) && !/\bnetto\b/i.test(l)).join('\n');
  const [, name = '', category = 'sonstiges'] = CHAINS.find(([re]) => re.test(head.join('\n'))) || CHAINS.find(([re]) => re.test(rest)) || [];
  // Unbekannter Laden: die erste sinnvolle Zeile ganz oben. Kommen gleich Artikel, ist der Kopf abgerissen.
  const top = lines.slice(0, 6);
  const items = top.findIndex((l) => priceOf(l));
  const candidate = name || (items >= 0 && items < 2) ? '' : top.slice(0, items < 0 ? 6 : items).find((l) => /\p{L}{4}/u.test(l) && (l.match(/\d/g) || []).length < 4
    && !/(stra(ss|ß)e|str\.|tel|www|http|@|bon|kasse|filiale|ust|steuer)/i.test(l));
  return { name: name || (candidate || '').replace(/[^\p{L}\p{N}&.' -]/gu, '').trim().slice(0, 60), category };
}

/** 21.12.26, 21.12.2026, 21/12/2026, auch "01:.12:2026". Ein Datum in der Zukunft oder vor über einem Jahr ist falsch gelesen. */
function findDate(text, today) {
  for (const [, d, m, y0] of text.matchAll(/(?<!\d)(\d{1,2})\s?[.,:%/-]{1,2}\s?(\d{1,2})\s?[.,:%/-]{1,2}\s?(20\d{2}|\d{2})(?!\d)/g)) {
    const y = y0.length === 2 ? `20${y0}` : y0;
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    if (date.getMonth() !== Number(m) - 1 || date.getDate() !== Number(d) || date > today || today - date > 400 * 864e5) continue;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  return null;
}

/**
 * Die Summe steht auf einem Bon meist zweimal, als Summe und als Zahlung, und ist die Summe der Artikel.
 * Stimmen zwei davon überein, ist sie sicher richtig gelesen.
 */
function findTotal(lines, items) {
  const read = (re) => lines.flatMap((l, i) => {
    if (!re.test(l) || TAX_TABLE.test(l) || /r[üu]ckgeld|zur[üu]ck/i.test(l)) return [];
    const p = priceOf(l) || (/\d/.test(l) || /\p{L}{4}/u.test(lines[i + 1] || '') ? null : priceOf(lines[i + 1]));
    return p?.cents > 0 ? [p.cents] : [];
  });
  const totals = TOTAL_KEYS.flatMap(read);
  const change = lines.filter((l) => /r[üu]ckgeld|zur[üu]ck/i.test(l)).map((l) => priceOf(l)?.cents || 0)[0] || 0;
  const paid = read(PAYMENT).flatMap((c) => (change ? [c - change] : [c]));
  const sum = items.reduce((s, i) => s + i.cents, 0);
  const sure = totals.find((c) => paid.includes(c) || c === sum) ?? paid.find((c) => c === sum);
  if (sure) return { total: sure, state: 'sicher' };
  if (totals.length || paid.length) return { total: totals[0] ?? paid[0], state: 'unsicher' };
  return { total: Math.max(0, sum), state: 'geschaetzt' };
}

const RANK = { sicher: 300, unsicher: 200, geschaetzt: 100 };
const worth = (r) => (r.fehler ? 0 : RANK[r.stand] + r.positionen.length);
/** Mehrere Leseversuche desselben Bons: Der beste zählt, Lücken füllen die anderen. Lesen zwei dieselbe Summe, ist sie sicher. */
export function bestReading(readings) {
  const [best, ...others] = [...readings].sort((a, b) => worth(b) - worth(a));
  if (best.fehler) return best;
  const good = others.filter((r) => !r.fehler);
  const fill = (key) => best[key] || good.find((r) => r[key])?.[key] || best[key];
  const agreed = best.stand === 'unsicher' && good.some((r) => r.stand === 'unsicher' && r.summe === best.summe);
  return { ...best, haendler: fill('haendler'), datum: fill('datum'), stand: agreed ? 'sicher' : best.stand };
}

/**
 * @param {string} text  OCR-Ergebnis
 * @returns {{ haendler: string, datum: string|null, summe: number, stand: 'sicher'|'unsicher'|'geschaetzt', kategorie: string,
 *             positionen: { name: string, preis: number }[], hinweis: string } | { fehler: string }}
 *          Beträge in Euro (Zahl), Datum als JJJJ-MM-TT. stand: Wie verlässlich ist die Summe? „geschaetzt“ heißt:
 *          Sie war nicht lesbar und ist aus den lesbaren Artikeln zusammengerechnet.
 */
export function parseReceipt(text, today = new Date()) {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l.length > 1);
  const shop = findShop(lines);

  // Artikel: Zeilen mit Preis vor der Summe
  const end = lines.findIndex((l) => TOTAL_KEYS.some((k) => k.test(l)));
  const items = [];
  for (const l of lines.slice(0, end < 0 ? lines.length : end)) {
    const p = priceOf(l);
    if (!p || NOT_AN_ITEM.test(l) || TAX_TABLE.test(l) || isDetail(l) || (end < 0 && PAYMENT.test(l)) || items.length >= 60 || Math.abs(p.cents) > 500000) continue;
    const name = l.slice(0, p.at).replace(/\s+\d+([.,]\d+)?\s*(x|stk|st\.?)\s*$/i, '').replace(/[|_*#~=„“”"—;}{]+/g, ' ').replace(/^[^\p{L}\d]+|[^\p{L}\d%).]+$/gu, '').trim();
    if (/\p{L}{2}/u.test(name)) items.push({ name: name.slice(0, 80), cents: p.cents });
  }

  const { total, state } = findTotal(lines, items);
  if (!total) return { fehler: 'kein Betrag' };
  let hinweis = '';
  if (/\bbar\b/i.test(text) && !/barcode/i.test(text)) hinweis = 'Bar bezahlt';
  else if (/(girocard|ec[- ]?karte|kartenzahlung|visa|mastercard|maestro|kontaktlos)/i.test(text)) hinweis = 'Mit Karte bezahlt';
  return {
    haendler: shop.name, datum: findDate(text, today), summe: total / 100, stand: state,
    kategorie: shop.category === 'sonstiges' && items.length >= 4 ? 'lebensmittel' : shop.category,
    positionen: items.map((i) => ({ name: i.name, preis: i.cents / 100 })), hinweis,
  };
}
