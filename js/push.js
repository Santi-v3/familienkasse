/* Mitteilungen aufs Handy (Web Push). Auf dem iPhone nur in der App vom Home-Bildschirm. */
import { eur } from './util.js';
import { state, prefs, me, memberName, isIncome } from './state.js';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const canPush = () => Boolean(state.backend?.push) && supported();
/** 'on' | 'off' | 'blocked' */
export async function pushState() {
  if (!canPush()) return 'off';
  if (Notification.permission === 'denied') return 'blocked';
  return (await subscription()) && Notification.permission === 'granted' ? 'on' : 'off';
}
const subscription = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
const fromB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Muss direkt aus einem Fingertipp heraus aufgerufen werden, sonst fragt iOS nicht. */
export async function enablePush() {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  await navigator.serviceWorker.register('sw.js');
  const reg = await navigator.serviceWorker.ready;
  const applicationServerKey = fromB64(await state.backend.push.publicKey());
  let sub = await reg.pushManager.getSubscription();
  const current = sub?.options.applicationServerKey;
  if (current && String(new Uint8Array(current)) !== String(applicationServerKey)) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  try { await state.backend.push.save(sub.toJSON(), prefs.push); } catch (e) { await sub.unsubscribe(); throw e; }
  return true;
}
export async function disablePush() {
  const sub = await subscription();
  if (!sub) return;
  await state.backend.push.remove(sub.endpoint);
  await sub.unsubscribe();
}
/** Welche Arten dieses Gerät bekommen will, an die Datenbank melden. */
export async function syncPushPrefs() {
  const sub = await subscription();
  if (sub) await state.backend.push.save(sub.toJSON(), prefs.push);
}

/** Probe an die eigenen Geräte. Meldet dieses Gerät vorher neu an, falls der Server es nicht mehr kennt. @returns {Promise<boolean>} angekommen beim Push-Dienst */
export async function testPush() {
  await syncPushPrefs();
  return (await state.backend.push.test()).sent > 0;
}

/* ---------- Senden ---------- */
let unavailable = false; // Funktion nicht eingerichtet: nicht bei jedem Eintrag neu versuchen. Ein Funkloch zählt nicht.
export async function send(kind, messages) {
  if (!state.backend?.push || unavailable || !messages.length) return 0;
  try { return (await state.backend.push.send(kind, messages)).sent; } catch (e) { unavailable = e?.context?.status === 404; console.warn('Mitteilungen sind nicht verfügbar', e); return 0; }
}

/**
 * Sagt den anderen Beteiligten Bescheid – nicht der ganzen Gruppe.
 * @param {''|'geändert'|'gelöscht'} what
 */
export function notifyEntry(col, x, what) {
  const by = me()?.name;
  const title = [by ? `${by}:` : '', col === 'expenses' ? x.title : isIncome(x) ? x.title : 'Geldübergabe', what].filter(Boolean).join(' ');
  const messages = state.members.filter((m) => m.userId && m.userId !== state.uid).flatMap((m) => {
    if (col === 'expenses') {
      const share = x.shares?.[m.id] || 0;
      return share || x.paidBy === m.id ? [{ user_id: m.userId, title, body: `${eur(x.amount)} · dein Anteil ${eur(share)}` }] : [];
    }
    if (![x.from, x.to].includes(m.id)) return [];
    return [{ user_id: m.userId, title, body: isIncome(x) ? `${eur(x.amount)} bei ${memberName(x.to)}, gehört ${memberName(x.from)}` : `${eur(x.amount)} von ${memberName(x.from)} an ${memberName(x.to)}` }];
  });
  send(what ? 'changes' : 'entries', messages);
}
