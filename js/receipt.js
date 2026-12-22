/**
 * Liest erkannten Text eines deutschen Kassenbons aus – ohne KI, nur mit
 * Mustern: Händler, Datum, Summe, Artikel, Zahlungsart.
 * Die Texterkennung selbst (OCR) macht Tesseract.js im Browser.
 */

/** Bekannte Händler → Anzeigename und Kategorie. */
const CHAINS = [
  [/\brewe\b/i, 'REWE', 'lebensmittel'], [/edeka/i, 'EDEKA', 'lebensmittel'], [/\blidl\b/i, 'Lidl', 'lebensmittel'],
  [/\baldi\b/i, 'ALDI', 'lebensmittel'], [/\bnetto\b(?!\s*[\d,.])/i, 'Netto', 'lebensmittel'], [/\bpenny\b/i, 'PENNY', 'lebensmittel'],
  [/kaufland/i, 'Kaufland', 'lebensmittel'], [/\bglobus\b/i, 'Globus', 'lebensmittel'], [/\bnorma\b/i, 'NORMA', 'lebensmittel'],
  [/tegut/i, 'tegut', 'lebensmittel'], [/\bdenns\b|alnatura/i, 'Bio-Markt', 'lebensmittel'], [/b[äa]ckerei|backhaus/i, 'Bäckerei', 'lebensmittel'],
  [/\bdm[- ]?drogerie|\bdm\b/i, 'dm', 'lebensmittel'], [/rossmann/i, 'Rossmann', 'lebensmittel'], [/m[üu]ller drogerie/i, 'Müller', 'lebensmittel'],
  [/\baral\b/i, 'Aral', 'mobilitaet'], [/\bshell\b/i, 'Shell', 'mobilitaet'], [/\besso\b/i, 'Esso', 'mobilitaet'], [/\bjet\b/i, 'JET', 'mobilitaet'],
  [/tankstelle|diesel|super e10/i, 'Tankstelle', 'mobilitaet'], [/deutsche bahn|db fernverkehr/i, 'Deutsche Bahn', 'mobilitaet'],
  [/ikea/i, 'IKEA', 'haushalt'], [/\bobi\b/i, 'OBI', 'haushalt'], [/bauhaus/i, 'BAUHAUS', 'haushalt'], [/hornbach/i, 'Hornbach', 'haushalt'],
  [/\btoom\b/i, 'toom', 'haushalt'], [/media ?markt/i, 'MediaMarkt', 'haushalt'], [/\bsaturn\b/i, 'Saturn', 'haushalt'], [/\btedi\b/i, 'TEDi', 'haushalt'],
  [/apotheke/i, 'Apotheke', 'gesundheit'],
  [/mc ?donald/i, "McDonald's", 'restaurant'], [/burger king/i, 'Burger King', 'restaurant'],
  [/restaurant|pizzeria|ristorante|gastst[äa]tte|\bcaf[eé]\b|imbiss|trinkgeld/i, '', 'restaurant'],
  [/kino|cinemaxx|\buci\b/i, 'Kino', 'freizeit'], [/thalia|hugendubel|buchhandlung/i, 'Buchhandlung', 'freizeit'],
  [/smyths|toys|spielwaren/i, 'Spielwaren', 'kinder'],
];

/** Preis am Zeilenende, z. B. "1,19 B", "12,50 €", "-0,25 A". */
const PRICE = /(-?\d{1,4}(?:\.\d{3})*,\d{2}|-?\d{1,4}\.\d{2})(?:\s*(?:€|eur|euro))?\s*(?:[*]?\s*[a-c0-9]{0,2})?\s*$/i;
/** Zeilen, die keine Artikel sind. */
const NOT_AN_ITEM = /(gegeben|r[üu]ckgeld|zur[üu]ck|mwst|\bust\b|netto(?!\s*markt)|steuer|brutto\s*\d|pfandr[üu]ck|punkte|payback|ersparnis|gespart|rabatt\s*gesamt)/i;
/** Schlüsselwörter für die Summe, in absteigender Zuverlässigkeit. */
const TOTAL_KEYS = [
  /zu\s*zahlen|zahlbetrag|endbetrag|endsumme/i,
  /\bsumme\b|gesamtbetrag|gesamt\b|\btotal\b/i,
  /\b(ec|giro|karte|kartenzahlung|girocard|visa|mastercard|maestro|bar)\b/i,
];

const toCents = (s) => {
  let t = s.replace(/\s/g, '');
  t = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};

/**
 * @param {string} text  OCR-Ergebnis
 * @returns {{ haendler: string, datum: string|null, summe: number, kategorie: string,
 *             positionen: { name: string, preis: number }[], hinweis: string } | { fehler: string }}
 *          Beträge in Euro (Zahl), Datum als JJJJ-MM-TT
 */
export function parseReceipt(text) {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l.length > 1);
  const out = { haendler: '', datum: null, summe: 0, kategorie: 'sonstiges', positionen: [], hinweis: '' };

  // Händler: bekannte Kette oder erste sinnvolle Zeile oben
  for (const [re, name, cat] of CHAINS) {
    if (re.test(text)) { out.haendler = name; out.kategorie = cat; break; }
  }
  if (!out.haendler) {
    const candidate = lines.slice(0, 6).find((l) => /[a-zäöü]{3}/i.test(l) && (l.match(/\d/g) || []).length < 4
      && !/(stra(ss|ß)e|str\.|tel|www|http|@|bon|kasse|filiale|ust|steuer)/i.test(l));
    if (candidate) out.haendler = candidate.replace(/[^\p{L}\p{N}&.' -]/gu, '').trim().slice(0, 60);
  }

  // Datum: 21.12.26, 21.12.2026, 21/12/2026
  const dm = text.match(/\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2}|\d{2})\b/);
  if (dm) {
    const [, d, m, y0] = dm;
    const y = y0.length === 2 ? `20${y0}` : y0;
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    if (date.getMonth() === Number(m) - 1 && date.getDate() === Number(d)) {
      out.datum = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Summe: erste Zeile mit dem zuverlässigsten Schlüsselwort und einem Preis
  let totalLine = -1;
  for (const key of TOTAL_KEYS) {
    for (let i = 0; i < lines.length && totalLine < 0; i++) {
      if (!key.test(lines[i]) || /gegeben|r[üu]ckgeld/i.test(lines[i])) continue;
      let m = lines[i].match(PRICE);
      let at = i;
      if (!m && lines[i + 1]) { m = lines[i + 1].match(PRICE); at = i + 1; }
      const c = m ? toCents(m[1]) : NaN;
      if (c > 0) { out.summe = c / 100; totalLine = at; }
    }
    if (totalLine >= 0) break;
  }

  // Artikel: Zeilen mit Preis vor der Summe
  const end = totalLine >= 0 ? totalLine : lines.length;
  for (let i = 0; i < end && out.positionen.length < 60; i++) {
    const l = lines[i];
    const m = l.match(PRICE);
    if (!m || NOT_AN_ITEM.test(l) || TOTAL_KEYS.some((k) => k.test(l))) continue;
    const name = l.slice(0, m.index).replace(/\s+\d+([.,]\d+)?\s*(x|stk|st\.?)\s*$/i, '').replace(/[|_*#~=]+/g, ' ').trim();
    const price = toCents(m[1]);
    if (!/[a-zäöüß]{2}/i.test(name) || !Number.isFinite(price) || Math.abs(price) > 500000) continue;
    out.positionen.push({ name: name.slice(0, 80), preis: price / 100 });
  }

  if (!out.summe && out.positionen.length) out.summe = out.positionen.reduce((s, p) => s + Math.round(p.preis * 100), 0) / 100;
  if (out.kategorie === 'sonstiges' && out.positionen.length >= 4) out.kategorie = 'lebensmittel';
  if (/\bbar\b/i.test(text) && !/barcode/i.test(text)) out.hinweis = 'Bar bezahlt';
  else if (/(girocard|ec[- ]?karte|kartenzahlung|visa|mastercard|maestro|kontaktlos)/i.test(text)) out.hinweis = 'Mit Karte bezahlt';
  return out.summe ? out : { fehler: 'kein Betrag' };
}
