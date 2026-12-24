// The optional connection to the home server. Kept in its own database, apart from her records,
// and never included in backups, because it belongs to this phone.
import { useSyncExternalStore } from 'react';
import { type Backup, dateOf, makeBackup, readBackup } from './logic';
import { type Lock, type Locked, lock, unlock } from './locked';
import { reminders } from './reminders';
import { getData, subscribe } from './store';

export interface Link { id: 'main'; url: string; token: string; pushKey: string; remind: boolean; stock: boolean; lock?: Lock; since: number; lastBackup?: number; problem?: 'push' | 'access' }
const WEEK = 7 * 864e5;

let link: Link | null = null;
const listeners = new Set<() => void>();
const db = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('medlog-link', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('link', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
const run = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const d = await db();
  try { return await new Promise<T>((ok, no) => { const t = d.transaction('link', mode), r = f(t.objectStore('link')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); }
};
async function save(next: Link | null) {
  if (next) await run('readwrite', (s) => s.put(next)); else await run('readwrite', (s) => s.delete('main'));
  link = next;
  listeners.forEach((f) => f());
}
const patch = async (p: Partial<Link>) => { if (link) await save({ ...link, ...p }); };
export const useLink = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => link);

/* ---------- talking to the server ---------- */

class Refused extends Error {}
async function call<T>(l: Pick<Link, 'url' | 'token'>, method: string, path: string, body?: unknown): Promise<T> {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 30000);
  let r: Response;
  const text = body === undefined ? undefined : JSON.stringify(body);
  try {
    r = await fetch(l.url + path, { method, headers: { Authorization: `Bearer ${l.token}`, ...(text ? { 'Content-Type': 'application/json' } : {}) }, body: text, signal: stop.signal, keepalive: !!text && text.length < 60000, credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch { throw new Error("Couldn't reach the Pi. Check your internet and try again."); } finally { clearTimeout(t); }
  if (r.status === 401) throw new Refused("The Pi didn't accept this connection. You may need a new code.");
  if (!r.ok) throw new Error('The Pi had a problem. Try again in a minute.');
  return r.json();
}

/** Reads the code from the server: medlog1.<address and secret>. */
export function readCode(code: string): { url: string; token: string } {
  const bad = new Error("That code isn't right. Copy the whole line, starting with medlog1.");
  const m = /^medlog1\.([\w-]+)$/.exec(code.replace(/\s+/g, ''));
  if (!m) throw bad;
  try {
    const x = JSON.parse(atob(m[1]!.replace(/-/g, '+').replace(/_/g, '/'))), u = new URL(x.u);
    if (u.protocol !== 'https:' || !u.hostname.endsWith('.ts.net') || !/^[\w-]{20,200}$/.test(x.t)) throw bad;
    return { url: u.origin, token: x.t };
  } catch { throw bad; }
}
export async function connect(code: string) {
  const c = readCode(code), s = await call<{ key: string }>(c, 'GET', '/status');
  await save({ id: 'main', ...c, pushKey: s.key, remind: false, stock: true, since: Date.now() });
}
export async function disconnect() {
  const l = link;
  if (l) {
    await call(l, 'PUT', '/reminders', { sub: null, items: [] }).catch(() => {});
    const s = await registration().then((r) => r?.pushManager?.getSubscription()).catch(() => null);
    await s?.unsubscribe().catch(() => {});
  }
  sent = '';
  await save(null);
}

/* ---------- reminders ---------- */

const registration = async () => ('serviceWorker' in navigator ? navigator.serviceWorker.ready : undefined);
export const canRemind = () => 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
const keyBytes = (k: string) => Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const subscribeTo = async (l: Link) => (await registration())!.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(l.pushKey) });

/** Must be called straight from a tap, or iPhone won't ask for permission. */
export async function remindersOn() {
  if (!link) return;
  const p = await Notification.requestPermission();
  if (p !== 'granted') throw new Error("Notifications are off for MedLog. Turn them on in your phone's Settings, under Notifications, then try again.");
  await subscribeTo(link);
  await patch({ remind: true, problem: undefined });
  try { await sync(true); } catch (e) { await patch({ remind: false }); throw e; }
}
export async function remindersOff() {
  if (!link) return;
  await call(link, 'PUT', '/reminders', { sub: null, items: [] });
  sent = '';
  await patch({ remind: false, problem: undefined });
}
export async function setStock(stock: boolean) { await patch({ stock }); await sync(true); }
export const testReminder = () => call(link!, 'POST', '/test', {});

let sent = '', sentAt = 0;
/** Sends the coming reminder times to the server when they've changed. */
async function sync(force = false) {
  const l = link;
  if (!l?.remind) return;
  const now = Date.now(), items = reminders(getData(), dateOf(new Date(now)), now, l.stock), reg = await registration();
  let sub = await reg?.pushManager.getSubscription();
  if (!sub && Notification.permission === 'granted') sub = await subscribeTo(l).catch(() => null);
  if (!sub) { if (l.problem !== 'push') await patch({ problem: 'push' }); throw new Error('Reminders stopped working. Turn them off and on again.'); }
  const mine = JSON.stringify([sub.endpoint, items]);
  if (!force && mine === sent && now - sentAt < 6 * 36e5) return;
  let r = await call<{ reminders: boolean; renew?: boolean }>(l, 'PUT', '/reminders', { sub: sub.toJSON(), items });
  if (r.renew) {
    await sub.unsubscribe();
    sub = await subscribeTo(l).catch(() => null);
    if (sub) r = await call(l, 'PUT', '/reminders', { sub: sub.toJSON(), items });
  }
  if (!r.reminders) { await patch({ problem: 'push' }); throw new Error('Reminders stopped working. Turn them off and on again.'); }
  sent = JSON.stringify([sub!.endpoint, items]); sentAt = now;
  if (link?.problem) await patch({ problem: undefined });
}

/* ---------- backups ---------- */

let backing: Promise<void> | null = null;
export function backupNow(): Promise<void> {
  return (backing ??= (async () => {
    const l = link;
    if (!l?.lock) return;
    await call(l, 'PUT', '/backups', await lock(JSON.stringify(makeBackup(getData(), dateOf(new Date()))), l.lock));
    await patch({ lastBackup: Date.now(), problem: link?.problem === 'access' ? undefined : link?.problem });
  })().finally(() => { backing = null; }));
}
export async function setLock(l: Lock) { await patch({ lock: l }); await backupNow(); }
export const listBackups = () => call<{ backups: { id: string; at: number; size: number }[] }>(link!, 'GET', '/backups').then((r) => r.backups);
export async function fetchBackup(id: string, password?: string): Promise<Backup> {
  const f = await call<Locked>(link!, 'GET', `/backups/${id}`);
  return readBackup(await unlock(f, password ?? link!.lock!));
}
/** The phone can open this backup without asking for the password. */
export const backupLate = (l: Link | null) => !!l?.lock && Date.now() - (l.lastBackup ?? l.since) > 2 * WEEK;

/* ---------- running quietly in the background ---------- */

async function catchUp() {
  if (!link || !navigator.onLine) return;
  try {
    await sync().catch((e) => { if (e instanceof Refused) throw e; });
    if (link?.lock && Date.now() - (link.lastBackup ?? 0) >= WEEK) await backupNow();
  } catch (e) { if (e instanceof Refused && link?.problem !== 'access') await patch({ problem: 'access' }); }
}
export async function startLink() {
  try { link = (await run('readonly', (s) => s.get('main') as IDBRequest<Link | undefined>)) ?? null; } catch { return; }
  let t = 0;
  const soon = (ms: number) => { clearTimeout(t); t = window.setTimeout(catchUp, ms); };
  subscribe(() => soon(1500));
  // Leaving the app right after marking a dose still updates the reminders.
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(t); catchUp(); } else soon(500); });
  window.addEventListener('online', () => soon(500));
  soon(500);
}
