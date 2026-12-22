/* Anleitung: Familienkasse als App auf den Home-Bildschirm legen.
   Die kleine Animation zeigt ein iPhone, auf dem nacheinander „Teilen“,
   „Zum Home-Bildschirm“ und das neue App-Symbol erscheinen. */
import { icon } from './util.js';

export function device() {
  const ua = navigator.userAgent;
  if (/iPhone|iPod/.test(ua)) return 'iphone';
  if (/iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ipad';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}
export const isInstalled = () => Boolean(navigator.standalone || matchMedia('(display-mode: standalone)').matches);

const phone = () => `
  <div class="phone play" aria-hidden="true"><div class="scr">
    <div class="page-mock"><i></i><i></i><i style="width:80%"></i><i style="width:70%"></i><i></i><i style="width:60%"></i></div>
    <div class="safari">${icon('chevron')}${icon('share')}${icon('doc')}</div>
    <div class="sheetmock"><div>${icon('doc')}Kopieren</div><div class="hl">${icon('addSquare')}Zum Home-Bildschirm</div><div>${icon('note')}Zu Notizen</div><div></div></div>
    <div class="home"><span></span><span></span><span></span><span></span><span></span><span></span><span class="me"><img src="icons/icon-192.png" alt=""></span></div>
    <span class="finger"></span>
  </div></div>`;

export function installGuide(kind = device()) {
  if (kind === 'android') {
    return `<div class="guide" style="grid-template-columns:1fr"><ol>
      <li><span>Die Seite in <b>Chrome</b> öffnen.</span></li>
      <li><span>Oben rechts auf <b>⋮</b> tippen.</span></li>
      <li><span><b>„App installieren“</b> oder <b>„Zum Startbildschirm hinzufügen“</b> wählen.</span></li>
      <li><span>Ab jetzt über das neue Symbol öffnen.</span></li></ol></div>`;
  }
  const where = kind === 'ipad' ? 'oben rechts' : 'unten in der Mitte (evtl. hinter ···)';
  return `<div class="guide">${phone()}<ol>
    <li><span>Die Seite in <b>Safari</b> öffnen und ${where} auf ${icon('share')} <b>Teilen</b> tippen.</span></li>
    <li><span>Nach unten wischen und ${icon('addSquare')} <b>„Zum Home-Bildschirm“</b> wählen.</span></li>
    <li><span><b>„Hinzufügen“</b> tippen – fertig. Ab jetzt über das neue Symbol öffnen.</span></li></ol></div>`;
}

/** Textfassung für die Einladung per WhatsApp & Co. */
export function installText(url) {
  return [
    `1. Diesen Link in Safari öffnen: ${url}`,
    '2. Unten auf „Teilen“ tippen → „Zum Home-Bildschirm“ → „Hinzufügen“',
    '3. Ab jetzt über das neue Symbol öffnen',
    '(Android: Link in Chrome öffnen, oben rechts ⋮ → „App installieren“)',
  ].join('\n');
}
