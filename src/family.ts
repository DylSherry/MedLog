// A family member's phone: shows the shared list and marks things as bought. It keeps no records of its own.
import { useSyncExternalStore } from 'react';
import { type Sealed, seal, unseal } from './locked';
import { Refused, call, readCode, registration, run, subscribeTo } from './link';
import { type Bought, type Share, isBought, isShare } from './share';

export interface View { id: 'view'; url: string; token: string; key: string; pushKey: string; alerts: boolean; share: Share | null; bought: Bought[]; off?: boolean; unread?: boolean }
let view: View | null = null;
const listeners = new Set<() => void>();
export const useView = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => view);

let queue: Promise<void> = Promise.resolve();
const change = (f: (v: View) => View | null): Promise<void> => {
  const next = queue.then(async () => {
    if (!view) return;
    const v = f(view);
    if (v) await run('readwrite', (s) => s.put(v)); else await run('readwrite', (s) => s.delete('view'));
    view = v;
    listeners.forEach((l) => l());
  });
  queue = next.catch(() => {});
  return next;
};
export async function loadView() {
  try { view = ((await run('readonly', (s) => s.get('view'))) as View | undefined) ?? null; } catch { view = null; }
}

type Reply = { key: string; share: Sealed | null; bought: ({ id: string } & Sealed)[]; alerts: boolean };
async function open(r: Reply, key: string): Promise<Pick<View, 'share' | 'bought'>> {
  const share = r.share && await unseal(r.share, key);
  if (share && !isShare(share)) throw new Error('This list is from a newer version of MedLog. Close the app and open it again to update.');
  const bought = await Promise.all(r.bought.map(async (b) => { try { const x = await unseal(b, key); return isBought(x) ? { ...x, id: b.id } : null; } catch { return null; } }));
  return { share: share as Share | null, bought: bought.filter((x): x is Bought => !!x) };
}

export async function join(code: string) {
  const c = readCode(code, 'medfam1');
  let r: Reply;
  try { r = await call<Reply>(c, 'GET', '/share'); } catch (e) { throw e instanceof Refused ? new Error('This code no longer works. Ask for a new one.') : e; }
  const v: View = { id: 'view', ...c, pushKey: r.key, alerts: false, ...(await open(r, c.key)) };
  await run('readwrite', (s) => s.put(v));
  view = v;
  listeners.forEach((l) => l());
}

export async function refresh() {
  const v = view;
  if (!v) return;
  try {
    const got = await open(await call<Reply>(v, 'GET', '/share'), v.key);
    await change((x) => (x.token === v.token ? { ...x, ...got, off: false } : x));
    if (v.alerts) await alertsOn(false).catch(() => {});
  } catch (e) {
    // Sharing was turned off: forget the list as well.
    if (e instanceof Refused) await change((x) => ({ ...x, share: null, bought: [], off: true }));
    else throw e;
  }
}

export async function markBought(b: Omit<Bought, 'id'>) {
  const v = view!, x: Bought = { ...b, id: crypto.randomUUID() };
  await call(v, 'PUT', '/bought', { id: x.id, ...(await seal(x, v.key)) });
  await change((y) => ({ ...y, bought: [...y.bought, x] }));
}
export async function cancelBought(id: string) {
  await call(view!, 'PUT', '/bought/remove', { ids: [id] });
  await change((y) => ({ ...y, bought: y.bought.filter((b) => b.id !== id) }));
}

/** From a tap it asks for permission. In the background it only renews what's already on. */
export async function alertsOn(ask = true) {
  const v = view!;
  if (ask && (await Notification.requestPermission()) !== 'granted') throw new Error("Notifications are off for MedLog. Turn them on in your phone's Settings, under Notifications, then try again.");
  let sub = await (await registration())!.pushManager.getSubscription() ?? await subscribeTo(v);
  let r = await call<{ alerts: boolean; renew?: boolean }>(v, 'PUT', '/alerts', { sub: sub.toJSON() });
  if (r.renew) {
    await sub.unsubscribe();
    sub = await subscribeTo(v);
    r = await call(v, 'PUT', '/alerts', { sub: sub.toJSON() });
  }
  if (!r.alerts) throw new Error("Alerts couldn't be turned on. Please try again.");
  if (!v.alerts) await change((x) => ({ ...x, alerts: true }));
}
export async function alertsOff() {
  await call(view!, 'PUT', '/alerts', { sub: null });
  await change((x) => ({ ...x, alerts: false }));
}
export const testAlert = () => call(view!, 'POST', '/test', {});
export async function leave() {
  await call(view!, 'PUT', '/alerts', { sub: null }).catch(() => {});
  await (await registration().then((r) => r?.pushManager?.getSubscription()).catch(() => null))?.unsubscribe().catch(() => {});
  await change(() => null);
}
