/* Ausgabe anlegen oder bearbeiten – inklusive Bon-Scan, Aufteilung nach
   Anteilen oder Artikeln, Notizen, Fotos und Daueraufträgen. */
import { $, $$, esc, eur, icon, parseCents, centsToInput, fmtNumber, today, CATEGORIES, category } from './util.js';
import { state, prefs, member, memberName, memberColor, activeMembers, me, expenses, byNewest, usualShare } from './state.js';
import { templateOf } from './series.js';
import { splitExpense, splitByItems, sumItems } from './money.js';
import { commonTitles, guessCategory } from './guess.js';
import { openSheet, closeSheet, toast, confirmBox } from './ui.js';
import { save, newId, shrinkImage, uploadPhoto, deletePhoto } from './data.js';
import { saveInSeries, untilOptions } from './recurring.js';
import { notifyEntry } from './push.js';
import { avatar, entryKinds } from './views.js';

const MODES = [['equal', 'Gleich'], ['shares', 'Anteile'], ['items', 'Artikel'], ['exact', 'Beträge']];
const HINTS = {
  equal: 'Alle Ausgewählten zahlen gleich viel.',
  shares: 'Mehr Anteile heißt mehr zahlen – gilt nur für diese Ausgabe.',
  items: 'Jeder Artikel wird auf die Personen darunter verteilt, nach ihren Anteilen.',
  exact: 'Trage für jede Person den genauen Betrag ein.',
};

/** Laufender Zustand des offenen Formulars (null = geschlossen). */
let E = null;

const normItem = (it) => ({
  name: String(it?.name ?? '').slice(0, 80),
  price: Math.round(Number(it?.price) || 0),
  on: it?.on !== false,
  who: Array.isArray(it?.who) ? it.who.filter(Boolean) : it?.who ? [it.who] : [],
});

/**
 * @param {object|null} existing  vorhandene Ausgabe oder null für neu
 * @param {{ draft?: object, scanFile?: File }} [opts]
 */
export function openEditor(existing = null, opts = {}) {
  const d = opts.draft;
  const src = d || existing || {};
  const mine = me();
  const people = [...activeMembers()];
  // Auch wer nicht mehr dabei ist, bleibt sichtbar, solange die Ausgabe mit der Person rechnet
  for (const id of new Set([...Object.keys(existing?.shares || {}), ...Object.keys(existing?.split?.parts || {})])) {
    if (!people.some((p) => p.id === id)) people.push(member(id) || { id, name: memberName(id) });
  }
  const payer = src.paidBy || (mine && !mine.archived ? mine.id : people[0]?.id);
  if (payer && !people.some((p) => p.id === payer) && member(payer)) people.push(member(payer));

  let mode = d?.mode || existing?.split?.mode || 'shares';
  const weights = Object.fromEntries(people.map((p) => [p.id, existing ? 1 : usualShare(p.id)]));
  const exact = {};
  if (d) { Object.assign(weights, d.weights); Object.assign(exact, d.exact); }
  else if (existing) {
    const parts = existing.split?.parts || {};
    if (mode === 'shares' || mode === 'items') Object.assign(weights, parts);
    if (mode === 'exact' || mode === 'percent') { mode = 'exact'; for (const [id, c] of Object.entries(existing.shares || {})) exact[id] = centsToInput(c); }
  }
  const included = new Set(d?.included || (existing ? Object.keys(existing.split?.parts || existing.shares || {}) : people.map((p) => p.id)));

  E = {
    id: existing?.id || d?.id || null,
    existing,
    people: people.map((p) => p.id),
    mode, weights, exact, included,
    items: (src.items || []).map(normItem),
    photos: [...(src.photos || [])],
    original: [...(existing?.photos || [])],
    fresh: (d?.photos || []).filter((p) => !existing?.photos?.includes(p)), // neu hochgeladen, noch nicht gesichert
    uploading: 0,
    // Betrag vom Bon: gilt, auch wenn die gelesenen Artikel nicht genau dazu passen
    scanned: d ? Boolean(d.scanned) : Boolean(existing?.items?.length && sumItems(existing.items.map(normItem)) !== existing.amount),
    catChosen: Boolean(existing || d),
  };

  const groups = state.groups;
  const series = existing && templateOf(state.expenses, existing);
  openSheet({
    id: 'edit-expense',
    title: E.id ? 'Ausgabe bearbeiten' : 'Neue Ausgabe',
    left: 'Abbrechen', right: 'Sichern', rightAct: 'editor-save',
    touched: Boolean(d || opts.scanFile),
    onClose: () => { if (E && !E.saved) E.fresh.forEach(deletePhoto); E = null; },
    body: `${existing || d ? '' : entryKinds('expense')}
      <div class="section"><div class="list">
        <label class="cell action has-icon"><span class="icon" style="background:var(--tint)">${icon('camera')}</span>
          <span class="cell-main"><span class="cell-title">Bon scannen</span><span class="cell-sub" id="scanInfo">Betrag, Datum und Artikel automatisch erkennen</span></span>
          <input type="file" accept="image/*" id="scanIn" hidden></label>
      </div></div>

      <div class="amount-box">
        <input id="eAmount" inputmode="decimal" placeholder="0,00" autocomplete="off" aria-label="Betrag in Euro" value="${esc(d ? d.amount : existing ? centsToInput(existing.amount) : '')}">
        <div class="muted">Euro</div>
      </div>

      <div class="section"><div class="list">
        <label class="cell"><input class="title-input" id="eTitle" placeholder="Wofür? z. B. Wocheneinkauf" value="${esc(src.title || '')}" autocomplete="off" list="eTitles" aria-label="Wofür"></label>
        <datalist id="eTitles">${commonTitles(expenses()).map((t) => `<option value="${esc(t)}"></option>`).join('')}</datalist>
      </div></div>

      <div class="section"><div class="list">
        <label class="cell field"><span>Datum</span><input type="date" id="eDate" value="${esc(src.date || today())}"></label>
        <label class="cell field"><span>Kategorie</span><select id="eCat">${CATEGORIES.map((c) => `<option value="${c.id}" ${c.id === (src.cat || 'lebensmittel') ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>${icon('chevronDown', 'chev')}</label>
        <label class="cell field"><span>Bezahlt von</span><select id="ePaid">${people.map((p) => `<option value="${esc(p.id)}" ${p.id === payer ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>${icon('chevronDown', 'chev')}</label>
        ${groups.length ? `<label class="cell field"><span>Anlass</span><select id="eGroup"><option value="">Keiner</option>${groups.map((g) => `<option value="${esc(g.id)}" ${g.id === (src.group || '') ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>${icon('chevronDown', 'chev')}</label>` : ''}
        ${series ? '' : `<label class="cell field"><span>Wiederholen</span><select id="eRepeat"><option value="">Nie</option><option value="monthly" ${src.repeat === 'monthly' ? 'selected' : ''}>Jeden Monat</option></select>${icon('chevronDown', 'chev')}</label>
        <label class="cell field" id="untilRow" hidden><span>Endet</span><select id="eUntil">${untilOptions(src.until)}</select>${icon('chevronDown', 'chev')}</label>`}
      </div>
      ${series ? '' : '<p class="section-foot" id="repeatInfo"></p>'}
      </div>

      <div class="section">
        <div class="section-head"><h2>Aufteilen</h2></div>
        <div class="seg" id="eModes" style="margin-bottom:8px">${MODES.map(([v, l]) => `<button type="button" data-mode="${v}">${l}</button>`).join('')}</div>
        <p class="section-foot" id="eHint" style="margin:0 4px 10px"></p>
        <div class="list" id="ePeople"></div>
        <p class="split-msg" id="eMsg" role="status"></p>
        <button type="button" class="btn suggest" id="eLast" data-last hidden></button>
      </div>

      <div class="section" id="eItemBox" hidden>
        <div class="section-head"><h2>Artikel</h2><span class="muted small" id="eItemSum"></span></div>
        <div class="list" id="eItems"></div>
        <p class="section-foot"><span id="eItemInfo"></span> Schalter aus = zahlt die Person, die bezahlt hat, selbst.</p>
      </div>

      <div class="section"><div class="list">
        <label class="cell field stack"><span class="cell-sub">Notizen</span><textarea id="eNotes" rows="3" placeholder="z. B. Garantie bis 2028, Restgeld bei Lena">${esc(src.notes || '')}</textarea></label>
      </div></div>

      <div class="section">
        <div class="section-head"><h2>Fotos</h2></div>
        <div class="list"><div class="photos" id="ePhotos"></div></div>
      </div>

      ${existing ? `<div class="section"><div class="list"><button class="cell destructive" data-act="delete-entry" data-col="expenses" data-id="${esc(existing.id)}">Eintrag löschen</button></div></div>` : ''}`,
  });

  const body = $('#sheetBody');
  body.addEventListener('input', onInput);
  body.addEventListener('change', onChange);
  body.addEventListener('click', onClick);
  drawPeople(); drawItems(); drawPhotos(); update();
  if (opts.scanFile) scan(opts.scanFile);
}

/* ---------- Zeichnen ---------- */
function drawPeople() {
  const el = $('#ePeople'); if (!el) return;
  $$('#eModes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === E.mode));
  $('#eHint').textContent = E.mode === 'shares' && E.scanned && E.items.length ? `${HINTS.shares} Zahlt jemand einzelne Sachen vom Bon allein, tippe auf „Artikel“.` : HINTS[E.mode];
  el.innerHTML = E.people.map((id) => {
    const on = E.included.has(id);
    let control = '';
    if (on && (E.mode === 'shares' || E.mode === 'items')) {
      control = `<span class="stepper"><button type="button" data-step="-1" data-id="${esc(id)}" aria-label="Weniger Anteile für ${esc(memberName(id))}">−</button><span class="share-val">${fmtNumber(E.weights[id] ?? 1)}</span><button type="button" data-step="1" data-id="${esc(id)}" aria-label="Mehr Anteile für ${esc(memberName(id))}">+</button></span>`;
    } else if (on && E.mode === 'exact') {
      control = `<input class="money-in" data-exact="${esc(id)}" inputmode="decimal" placeholder="0,00" value="${esc(E.exact[id] || '')}" aria-label="Betrag für ${esc(memberName(id))}">`;
    }
    return `<div class="cell person ${on ? '' : 'off'}">
      <button type="button" class="pick ${on ? 'on' : ''}" data-toggle="${esc(id)}" aria-pressed="${on}">
        <span class="check">${icon('check')}</span>${avatar(id)}
        <span class="cell-main"><span class="cell-title">${esc(memberName(id))}</span><span class="cell-sub" data-amt="${esc(id)}"></span></span></button>
      ${control}</div>`;
  }).join('');
}

function drawItems() {
  const el = $('#eItems'); if (!el) return;
  $('#eItemBox').hidden = E.mode !== 'items';
  $('#eItemInfo').textContent = E.scanned ? 'Der Betrag oben kommt vom Bon und bleibt, auch wenn du Artikel änderst.' : 'Der Betrag oben rechnet sich aus den Artikeln.';
  const payer = $('#ePaid').value;
  const people = [...E.included];
  el.innerHTML = E.items.map((it, i) => {
    const all = !it.who.length;
    const chips = `<button type="button" class="pchip ${all ? 'on' : ''}" data-item-all="${i}" aria-pressed="${all}">Alle</button>${people.map((id) => {
      const on = it.who.includes(id);
      return `<button type="button" class="pchip ${on ? 'on' : ''}" style="--c:${esc(memberColor(id))}" data-item-who="${i}" data-id="${esc(id)}" aria-pressed="${on}">${esc(memberName(id))}</button>`;
    }).join('')}`;
    return `<div class="cell item ${it.on ? '' : 'out'}">
      <input type="checkbox" class="switch" data-item-on="${i}" ${it.on ? 'checked' : ''} aria-label="${esc(it.name || 'Artikel')} mit aufteilen">
      <input class="item-name" data-item-name="${i}" value="${esc(it.name)}" placeholder="Artikel" aria-label="Artikel">
      <input class="item-price" data-item-price="${i}" value="${it.price ? centsToInput(it.price) : ''}" inputmode="decimal" placeholder="0,00" aria-label="Preis">
      <button type="button" class="del-x" data-item-del="${i}" aria-label="Artikel entfernen">${icon('x')}</button>
      ${it.on ? `<div class="who">${chips}</div>`
        : `<div class="who-note">zahlt ${esc(memberName(payer))} selbst</div>`}
    </div>`;
  }).join('') + `
    <button type="button" class="cell action" data-item-add>${icon('plusCircle')}<span class="cell-main"><span class="cell-title">Artikel hinzufügen</span></span></button>`;
  $$('#eItems .cell.action svg').forEach((s) => { s.style.width = '1.4rem'; s.style.height = '1.4rem'; });
}

function drawPhotos() {
  const el = $('#ePhotos'); if (!el) return;
  el.innerHTML = E.photos.map((p, i) => `<figure><img data-photo="${esc(p)}" alt="Foto" data-act="zoom"><button type="button" class="remove" data-photo-del="${i}" aria-label="Foto entfernen">${icon('x')}</button></figure>`).join('')
    + Array.from({ length: E.uploading }, () => '<figure><span class="spin"></span></figure>').join('')
    + `<label class="add">${icon('camera')}Foto<input type="file" accept="image/*" multiple id="photoIn" hidden></label>`;
}

/** Eigene letzte ungleiche Aufteilung dieser Kategorie, z. B. „Mama 2, Papa 1“ – als Vorschlag, nie automatisch. */
function lastSplit() {
  const cat = $('#eCat').value;
  const e = expenses().filter((x) => x.cat === cat && x.createdBy === state.uid && x.split?.mode === 'shares').sort(byNewest)
    .find((x) => new Set(Object.values(x.split.parts)).size > 1 || Object.keys(x.split.parts).length < E.people.length);
  if (!e || !Object.keys(e.split.parts).every((id) => E.people.includes(id))) return null;
  const parts = e.split.parts;
  const same = Object.keys(parts).length === E.included.size && Object.entries(parts).every(([id, w]) => E.included.has(id) && (E.weights[id] ?? 1) === w);
  return same ? null : { parts, label: Object.entries(parts).map(([id, w]) => `${memberName(id)} ${fmtNumber(w)}`).join(', ') + without(Object.keys(parts)) };
}
/** Fehlt jemand, muss man es am Knopf sehen. */
function without(ids) { const gone = E.people.filter((id) => !ids.includes(id)).map(memberName); return gone.length ? ` (ohne ${gone.join(' und ')})` : ''; }
function updateSuggestion() {
  const b = $('#eLast');
  const s = prefs.suggest && !E.existing && (E.mode === 'shares' || E.mode === 'items') ? lastSplit() : null;
  b.hidden = !s;
  if (s) b.textContent = `Wie zuletzt: ${s.label}`;
}

/* ---------- Berechnen ---------- */
function readParts() {
  const parts = {};
  for (const id of E.included) {
    if (E.mode === 'equal') parts[id] = 1;
    else if (E.mode === 'exact') { const c = parseCents(E.exact[id] || ''); parts[id] = Number.isNaN(c) ? (E.exact[id] ? NaN : 0) : c; }
    else parts[id] = E.weights[id] ?? 1;
  }
  return parts;
}
function compute(total) {
  const parts = readParts();
  const r = E.mode === 'items'
    ? splitByItems(total, E.items, parts, $('#ePaid').value)
    : splitExpense(total, E.mode, parts);
  return { ...r, parts };
}
function update() {
  if (!E) return;
  const total = parseCents($('#eAmount').value);
  const r = compute(total);
  for (const el of $$('[data-amt]')) {
    const v = r.shares?.[el.dataset.amt];
    el.textContent = !E.included.has(el.dataset.amt) ? 'nicht beteiligt' : total > 0 && r.shares ? `zahlt ${eur(v || 0)}` : '–';
  }
  const msg = $('#eMsg');
  msg.className = 'split-msg' + (r.error && total > 0 ? ' bad' : '');
  if (!(total > 0)) msg.textContent = E.mode === 'items' ? 'Füge unten Artikel hinzu. Der Betrag rechnet sich von selbst.' : 'Gib oben den Betrag ein.';
  else if (r.error) msg.textContent = r.error;
  else if (E.mode === 'items') msg.textContent = r.diff ? `Die Artikel ergeben ${eur(sumItems(E.items))}. ${r.diff > 0 ? `Die übrigen ${eur(r.diff)} werden` : `Die ${eur(-r.diff)} zu viel, z. B. Rabatt, werden`} anteilig verteilt.${r.diff > 0 && E.scanned ? ' Fehlt ein Artikel, füge ihn hinzu.' : ''}` : 'Artikel ergeben genau den Betrag.';
  else if (E.mode === 'equal') msg.textContent = `${eur(Math.floor(total / E.included.size))} pro Person`;
  else msg.textContent = 'Passt – alles verteilt.';

  updateSuggestion();
  $('#eItemSum').textContent = E.items.length ? eur(sumItems(E.items)) : '';
  const rep = $('#repeatInfo');
  if (rep) {
    const on = $('#eRepeat')?.value === 'monthly';
    $('#untilRow').hidden = !on;
    const day = Number(($('#eDate').value || today()).slice(8, 10));
    rep.textContent = on ? `Wird jeden Monat am ${day}. automatisch eingetragen (bei kürzeren Monaten am Monatsende).` : '';
  }
  return r;
}
/** Bei Artikeln von Hand ist der Betrag immer ihre Summe. Nach einem Scan gilt, was auf dem Bon steht oder eingetippt wurde, auch wenn man falsch gelesene Artikel ändert oder löscht. */
function amountFromItems() {
  if (E.scanned) return;
  const sum = sumItems(E.items);
  $('#eAmount').value = sum ? centsToInput(sum) : '';
  E.typed = false;
}
function setMode(mode) {
  if (!E || E.mode === mode) return;
  E.mode = mode;
  if (mode === 'items' && E.typed && sumItems(E.items)) amountFromItems();
  drawPeople(); drawItems(); update();
}

/** Wer nicht mehr beteiligt ist, soll auch bei keinem Artikel mehr stehen. Bleibt niemand, gilt der Artikel für alle. */
function forgetExcluded() { for (const it of E.items) it.who = it.who.filter((id) => E.included.has(id)); }

/* ---------- Eingaben ---------- */
function onInput(e) {
  const t = e.target;
  if (t.dataset.exact) { E.exact[t.dataset.exact] = t.value; update(); return; }
  if (t.dataset.itemName != null) { E.items[Number(t.dataset.itemName)].name = t.value.slice(0, 80); return; }
  if (t.dataset.itemPrice != null) { const c = parseCents(t.value); E.items[Number(t.dataset.itemPrice)].price = Number.isNaN(c) ? 0 : c; amountFromItems(); update(); return; }
  if (t.id === 'eAmount') { E.typed = true; update(); }
  if (t.id === 'eTitle') guessFromTitle();
}
function onChange(e) {
  const t = e.target;
  if (t.id === 'scanIn' && t.files[0]) { scan(t.files[0]); t.value = ''; }
  else if (t.id === 'photoIn' && t.files.length) { addPhotos([...t.files]); t.value = ''; }
  else if (t.dataset.itemOn != null) { E.items[Number(t.dataset.itemOn)].on = t.checked; drawItems(); update(); }
  else if (t.id === 'ePaid') { drawItems(); update(); }
  else if (t.id === 'eCat') { E.catChosen = true; update(); }
  else if (t.id === 'eRepeat' || t.id === 'eDate') update();
}
/** Solange niemand selbst eine Kategorie gewählt hat, folgt sie dem Titel. */
function guessFromTitle() {
  if (E.catChosen) return;
  const cat = guessCategory($('#eTitle').value, expenses()) || 'lebensmittel';
  if ($('#eCat').value !== cat) { $('#eCat').value = cat; updateSuggestion(); }
}
function onClick(e) {
  const t = e.target.closest('button,[data-act]'); if (!t || !E) return;
  const d = t.dataset;
  if (d.mode) setMode(d.mode);
  else if (d.last != null) {
    const s = lastSplit(); if (!s) return;
    E.included = new Set(Object.keys(s.parts)); forgetExcluded();
    Object.assign(E.weights, s.parts);
    drawPeople(); drawItems(); update();
  } else if (d.toggle) {
    if (E.included.has(d.toggle)) {
      if (E.included.size === 1) { toast('Mindestens eine Person muss beteiligt sein.'); return; }
      E.included.delete(d.toggle); forgetExcluded();
    } else E.included.add(d.toggle);
    drawPeople(); drawItems(); update();
  } else if (d.step) {
    const v = (E.weights[d.id] ?? 1) + Number(d.step);
    E.weights[d.id] = Math.max(0, Math.min(99, v));
    drawPeople(); update();
  } else if (d.itemAdd != null) {
    E.items.push(normItem({}));
    drawPeople(); drawItems(); update();
    const names = $$('.item-name'); names[names.length - 1]?.focus();
  } else if (d.itemDel != null) {
    if (E.items.splice(Number(d.itemDel), 1)[0].price) amountFromItems();
    drawPeople(); drawItems(); update();
  } else if (d.itemAll != null) { E.items[Number(d.itemAll)].who = []; drawItems(); update(); }
  else if (d.itemWho != null) {
    const item = E.items[Number(d.itemWho)];
    const people = [...E.included];
    let who = item.who.filter((id) => people.includes(id)); // von „Alle“ aus wählt der erste Tipp nur diese Person
    who = who.includes(d.id) ? who.filter((id) => id !== d.id) : [...who, d.id];
    item.who = people.every((id) => who.includes(id)) ? [] : who;
    drawItems(); update();
  } else if (d.photoDel != null) {
    E.photos.splice(Number(d.photoDel), 1); drawPhotos();
  }
}

/* ---------- Fotos und Bon-Scan ---------- */
/** Lädt ein Bild hoch und hängt es an `form` – wurde das Fenster inzwischen geschlossen, wird es wieder gelöscht. */
async function attach(form, blob) {
  form.uploading += 1; drawPhotos();
  const id = await uploadPhoto(await blob);
  form.uploading -= 1;
  if (E !== form) { if (id) deletePhoto(id); return; }
  if (id) { form.photos.push(id); form.fresh.push(id); }
  drawPhotos();
}
async function addPhotos(files) {
  const form = E;
  for (const f of files) { if (E !== form) return; await attach(form, shrinkImage(f)); }
}

async function scan(file) {
  const form = E;
  if (form.scanned && !(await confirmBox('Anderen Bon einlesen?', 'Betrag, Datum und Artikel werden durch die vom neuen Bon ersetzt.', 'Einlesen'))) return;
  if (E !== form) return;
  const info = $('#scanInfo');
  const set = (html) => { if (E === form && info) info.innerHTML = html; };
  set('<span class="spin" style="display:inline-block;vertical-align:-3px;width:.9rem;height:.9rem"></span> Bereite Texterkennung vor …');
  const image = await shrinkImage(file, 2000, 0.85);
  if (E !== form) return;
  const upload = attach(form, image);
  try {
    const r = await state.backend.scan(image, (p, attempt) => set(`<span class="spin" style="display:inline-block;vertical-align:-3px;width:.9rem;height:.9rem"></span> ${attempt ? `Schwer zu lesen, Versuch ${attempt + 1}` : 'Lese den Bon'} … ${Math.round(p * 100)} %`));
    if (E !== form) return;
    if (!r || r.fehler) { set('<b class="warn">Kein Betrag erkannt.</b> Bitte näher, gerade und hell fotografieren. Oder trag ihn von Hand ein, das Foto bleibt am Eintrag.'); return; }
    const total = Math.round(Number(r.summe) * 100);
    const old = form.fromScan || {}; // vom vorigen Bon in diesem Eintrag
    if (r.haendler && [undefined, '', old.title].includes($('#eTitle').value)) $('#eTitle').value = String(r.haendler).slice(0, 120);
    const known = r.stand !== 'geschaetzt'; // sonst fehlt die Summe auf dem Foto, und die lesbaren Artikel sind zu wenig
    $('#eAmount').value = known ? centsToInput(total) : '';
    if (/^\d{4}-\d\d-\d\d$/.test(r.datum || '') && r.datum <= today()) $('#eDate').value = r.datum;
    if (CATEGORIES.some((c) => c.id === r.kategorie)) { $('#eCat').value = r.kategorie; E.catChosen = true; }
    const items = (r.positionen || []).map((p) => normItem({ name: p.name, price: Math.round(Number(p.preis) * 100) })).filter((p) => p.name && p.price);
    if (items.length || form.scanned) E.items = items; // geteilt wird nach Anteilen; wer einzelne Artikel zuordnen will, tippt auf „Artikel“
    E.typed = false;
    E.scanned = true;
    const n = $('#eNotes');
    n.value = [...n.value.split('\n').filter((line) => line && line !== old.note), r.hinweis].filter(Boolean).join('\n');
    form.fromScan = { title: r.haendler ? $('#eTitle').value : old.title, note: r.hinweis };
    drawPeople(); drawItems(); update();
    const found = [r.haendler || 'Beleg', known && eur(total), items.length && `${items.length} Artikel`].filter(Boolean).map(esc).join(' · ');
    const check = known ? r.stand === 'unsicher' && 'Bitte den Betrag prüfen, er war schlecht zu lesen.' : `Die Summe ist nicht lesbar. Trag oben ein, was bezahlt wurde. Die lesbaren Artikel ergeben ${eur(total)}.`;
    const date = !r.datum && 'Das Datum war nicht lesbar, bitte prüfen.';
    set(`Erkannt: ${found}. ${check || date ? `<b class="warn">${[check, date].filter(Boolean).join(' ')}</b>` : 'Bitte kurz prüfen.'}`);
  } catch (err) {
    console.error(err);
    set('Der Bon konnte nicht gelesen werden. Bitte von Hand eintragen.');
  } finally {
    await upload;
  }
}

/* ---------- Speichern ---------- */
export async function saveEditor() {
  if (!E) return;
  const title = $('#eTitle').value.trim() || category($('#eCat').value).name;
  const total = parseCents($('#eAmount').value);
  const date = $('#eDate').value;
  if (!(total > 0) && E.mode === 'items') { $('#eItemBox').scrollIntoView({ block: 'center', behavior: 'smooth' }); toast('Bitte Artikel mit Preis eintragen.'); return; }
  if (!(total > 0)) { $('#eAmount').focus(); toast('Bitte den Betrag eingeben.'); return; }
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) { toast('Bitte ein Datum wählen.'); return; }
  if (E.uploading) { toast('Fotos werden noch hochgeladen …'); return; }
  const r = compute(total);
  if (r.error) { $('#eMsg').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }

  const twin = !E.id && expenses().find((x) => x.amount === total && x.date === date);
  if (twin && !(await confirmBox('Steht das schon drin?', `„${twin.title}“ über ${eur(total)} vom selben Tag, bezahlt von ${memberName(twin.paidBy)}.`, 'Trotzdem sichern'))) return;
  if (!E) return;

  const now = new Date().toISOString();
  const id = E.id || newId('expenses');
  const ex = E.existing || {};
  const repeat = $('#eRepeat')?.value || '';
  const doc = {
    title: title.slice(0, 120), amount: total, date,
    cat: $('#eCat').value, group: $('#eGroup')?.value || '', paidBy: $('#ePaid').value,
    split: { mode: E.mode, parts: Object.fromEntries(Object.entries(r.parts).map(([k, v]) => [k, E.mode === 'equal' ? 1 : v])) },
    shares: r.shares,
    notes: $('#eNotes').value.trim().slice(0, 4000),
    photos: E.photos,
    items: E.items.filter((i) => i.name || i.price).slice(0, 80),
    createdAt: ex.createdAt || now, createdBy: ex.createdBy || state.uid || '',
    updatedAt: now, updatedBy: state.uid || '',
  };
  if (repeat) { doc.repeat = repeat; if ($('#eUntil').value) doc.until = $('#eUntil').value; }

  $('#sheetRight').disabled = true;
  const form = E;
  form.saved = true; // wird das Fenster schon vorher geschlossen, bleiben die Fotos trotzdem
  const ok = form.existing && templateOf(state.expenses, ex) ? await saveInSeries('expenses', ex, doc) : await save('expenses', id, doc);
  if (!ok) {
    form.saved = false;
    if (E === form) $('#sheetRight').disabled = false; else form.fresh.forEach(deletePhoto);
    return;
  }
  [...form.original, ...form.fresh].filter((p) => !form.photos.includes(p)).forEach(deletePhoto);
  const isNew = !form.id;
  notifyEntry('expenses', doc, isNew ? '' : 'geändert');
  if (E === form) closeSheet();
  toast(isNew ? (repeat ? 'Gesichert – kommt jetzt jeden Monat' : 'Ausgabe gesichert') : 'Änderungen gesichert');
}

/** Für das Wiederherstellen nach einem Neuladen der Seite. */
export function editorDraft() {
  if (!E || !$('#eTitle')) return null;
  return {
    id: E.id, title: $('#eTitle').value, amount: $('#eAmount').value, date: $('#eDate').value,
    cat: $('#eCat').value, group: $('#eGroup')?.value, paidBy: $('#ePaid').value, repeat: $('#eRepeat')?.value, until: $('#eUntil')?.value,
    mode: E.mode, weights: E.weights, exact: E.exact, included: [...E.included], scanned: E.scanned,
    items: E.items, photos: E.photos, notes: $('#eNotes').value,
  };
}
export const editorIsOpen = () => Boolean(E);
