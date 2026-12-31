// The optional connection to the home server. Kept in its own database, apart from her records,
// and never included in backups, because it belongs to this phone.
import { useSyncExternalStore } from 'react';
import { type Backup, dateOf, makeBackup, readBackup, tidy } from './logic';
import { type Lock, type Locked, type Sealed, lock, newShareKey, seal, unlock, unseal } from './locked';
import { reminders } from './reminders';
import { type Bought, buyAlerts, isBought, shareOf } from './share';
import { commit, getData, subscribe } from './store';

export interface Link { id: 'main'; url: string; token: string; pushKey: string; remind: boolean; stock: boolean; lock?: Lock; since: number; lastBackup?: number; problem?: 'push' | 'access'; family?: Family }
/** Her side of family sharing. `handled` holds bought items already dealt with, so none can be added twice. */
export interface Family { token: string; key: string; planned: Record<string, number>; joined: boolean; handled: string[] }
const WEEK = 7 * 864e5;

let link: Link | null = null;
const listeners = new Set<() => void>();
const db = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('medlog-link', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('link', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
export const run = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const d = await db();
  try { return await new Promise<T>((ok, no) => { const t = d.transaction('link', mode), r = f(t.objectStore('link')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); }
};
async function save(next: Link | null) {
  if (next) await run('readwrite', (s) => s.put(next)); else await run('readwrite', (s) => s.delete('main'));
  link = next;
  listeners.forEach((f) => f());
}
// One change at a time, so two that overlap can't undo each other.
let queue: Promise<void> = Promise.resolve();
const patch = (p: Partial<Link> | ((l: Link) => Partial<Link>)): Promise<void> => {
  const next = queue.then(async () => { if (link) await save({ ...link, ...(typeof p === 'function' ? p(link) : p) }); });
  queue = next.catch(() => {});
  return next;
};
export const useLink = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => link);

/* ---------- talking to the server ---------- */

export class Refused extends Error {}
export async function call<T>(l: Pick<Link, 'url' | 'token'>, method: string, path: string, body?: unknown): Promise<T> {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 30000);
  let r: Response;
  const text = body === undefined ? undefined : JSON.stringify(body);
  try {
    r = await fetch(l.url + path, { method, headers: { Authorization: `Bearer ${l.token}`, ...(text ? { 'Content-Type': 'application/json' } : {}) }, body: text, signal: stop.signal, keepalive: !!text && text.length < 60000, credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch { throw new Error("Couldn't reach your home server. Check your internet and try again."); } finally { clearTimeout(t); }
  if (r.status === 401) throw new Refused("Your home server didn't accept this connection. You may need a new code.");
  if (r.status === 404) throw new Error('Your home server needs an update before this works.');
  if (!r.ok) throw new Error('Your home server had a problem. Try again in a minute.');
  return r.json();
}

/** Reads a code: medlog1.<address and secret> from the server, or medfam1.<the same, plus the key> from her phone. */
export function readCode(code: string, kind = 'medlog1'): { url: string; token: string; key: string } {
  const bad = new Error(`That code isn't right. Copy the whole line, starting with ${kind}.`), text = code.replace(/\s+/g, '');
  if (kind === 'medlog1' && text.startsWith('medfam1.')) throw new Error("That's a family code. It goes in on the family member's phone, on MedLog's welcome screen.");
  if (kind === 'medfam1' && text.startsWith('medlog1.')) throw new Error("That's the code for the main phone. Ask for the family code, which starts with medfam1.");
  const m = /^(\w+)\.([\w-]+)$/.exec(text);
  if (m?.[1] !== kind) throw bad;
  try {
    const x = JSON.parse(atob(m[2]!.replace(/-/g, '+').replace(/_/g, '/'))), u = new URL(x.u);
    if (u.protocol !== 'https:' || !u.hostname.endsWith('.ts.net') || !/^[\w-]{20,200}$/.test(x.t) || (kind === 'medfam1' && !/^[\w+/]{43}=$/.test(x.k))) throw bad;
    return { url: u.origin, token: x.t, key: x.k };
  } catch { throw bad; }
}
export async function connect(code: string) {
  const { url, token } = readCode(code), c = { url, token }, s = await call<{ key: string }>(c, 'GET', '/status');
  await save({ id: 'main', ...c, pushKey: s.key, remind: false, stock: true, since: Date.now() });
}
export async function disconnect() {
  if (link?.family) await shareOff(); // if this can't reach the Pi, stay connected rather than leave the list shared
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

export const registration = async () => ('serviceWorker' in navigator ? navigator.serviceWorker.ready : undefined);
export const canRemind = () => 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
const keyBytes = (k: string) => Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export const subscribeTo = async (l: Pick<Link, 'pushKey'>) => (await registration())!.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(l.pushKey) });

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

/* ---------- family sharing, her side ---------- */

let bought: Bought[] = [];
const setBought = (b: Bought[]) => { bought = b; listeners.forEach((f) => f()); };
export const useBought = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => bought);

export async function shareOn() {
  const r = await call<{ token: string }>(link!, 'PUT', '/family', { on: true });
  await patch({ family: { token: r.token, key: newShareKey(), planned: {}, joined: false, handled: [] } });
  await syncFamily(true);
}
export async function shareOff() {
  await call(link!, 'PUT', '/family', { on: false });
  shared = '';
  setBought([]);
  await patch({ family: undefined });
}
export const familyCode = (l: Link) => `medfam1.${btoa(JSON.stringify({ u: l.url, t: l.family!.token, k: l.family!.key })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')}`;

let shared = '', sharedAt = 0;
/** Sends the locked list when it has changed, and picks up anything marked as bought. */
export async function syncFamily(force = false) {
  const l = link, f = l?.family;
  if (!l || !f) return;
  const now = Date.now(), today = dateOf(new Date(now)), list = shareOf(getData(), today, 0), alerts = buyAlerts(getData(), today, now, f.planned);
  const mine = JSON.stringify([f.token, list, alerts.at]), age = now - sharedAt, same = mine === shared && !force;
  if (same && age < 60_000) return;
  type Reply = { off?: true; bought: ({ id: string } & Sealed)[]; joined: boolean };
  const r = same && age < 6 * 36e5 ? await call<Reply>(l, 'GET', '/bought') : await call<Reply>(l, 'PUT', '/share', { share: await seal({ ...list, at: now }, f.key), alerts: alerts.at });
  if (link?.family?.token !== f.token) return; // sharing was turned off or restarted meanwhile
  if (r.off) { shared = ''; setBought([]); await patch({ family: undefined }); return; }
  shared = mine; sharedAt = now;
  const handled = link.family.handled, waiting = r.bought.map((b) => b.id), left = handled.filter((id) => waiting.includes(id));
  if (left.length) await call(l, 'PUT', '/bought/remove', { ids: left });
  const open = await Promise.all(r.bought.filter((b) => !handled.includes(b.id)).map(async (b) => {
    try { const x = await unseal(b, f.key); return isBought(x) ? { ...x, id: b.id } : null; } catch { return null; }
  }));
  // Read `handled` again: she may have confirmed something while this was on its way.
  setBought(open.filter((x): x is Bought => !!x && !link?.family?.handled.includes(x.id)));
  await patch((x) => (x.family ? { family: { ...x.family, planned: alerts.planned, joined: r.joined, handled: x.family.handled.filter((id) => waiting.includes(id)) } } : {}));
}

/** Adds what was bought to her stock, or with `n` null just clears it. */
export async function settleBought(b: Bought, n: number | null) {
  if (!bought.includes(b)) return; // already done, such as by a double tap
  setBought(bought.filter((x) => x !== b));
  await patch((l) => (l.family ? { family: { ...l.family, handled: [...l.family.handled, b.id] } } : {}));
  const m = n ? getData().meds.find((x) => x.id === b.medId && !x.removed) : undefined;
  if (m && n) await commit({ meds: [{ ...m, stock: tidy(m.stock + n), lastFill: n }] });
  if (link) await call(link, 'PUT', '/bought/remove', { ids: [b.id] }).catch(() => {}); // tried again on the next sync
}

/* ---------- running quietly in the background ---------- */

async function catchUp() {
  if (!link || !navigator.onLine) return;
  try {
    await sync().catch((e) => { if (e instanceof Refused) throw e; });
    await syncFamily().catch((e) => { if (e instanceof Refused) throw e; });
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
  setInterval(() => { if (!document.hidden && link?.family) catchUp(); }, 90_000);
  soon(500);
}
