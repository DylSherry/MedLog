// Everything lives in IndexedDB on this phone. A copy is held in memory for the screens to read.
import { useSyncExternalStore } from 'react';
import { type Data, type Table, TABLES, createDueDoses, dateOf, firstData, keyOf, tidy } from './logic';

const DB = 'medlog', VERSION = 1;
let db: IDBDatabase, data: Data;
const listeners = new Set<() => void>();
let onError: (e: unknown) => void = () => {};
export const setErrorHandler = (f: typeof onError) => { onError = f; };

const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open(DB, VERSION);
  // One step per version. Never edit a step that has shipped: add a new one, so no data is lost on update.
  r.onupgradeneeded = (e) => {
    if (e.oldVersion < 1) for (const t of TABLES) r.result.createObjectStore(t, { keyPath: keyOf(t) });
  };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});

const finish = (tx: IDBTransaction) => new Promise<void>((ok, no) => {
  tx.oncomplete = () => ok();
  tx.onerror = tx.onabort = () => no(tx.error);
});

async function readAll(): Promise<Data> {
  const tx = db.transaction(TABLES);
  const rows = await Promise.all(TABLES.map((t) => new Promise<unknown[]>((ok, no) => {
    const r = tx.objectStore(t).getAll();
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  })));
  return Object.fromEntries(TABLES.map((t, i) => [t, rows[i]])) as unknown as Data;
}

export async function start() {
  db = await open();
  db.onversionchange = () => db.close();
  data = await readAll();
  if (!data.settings.length) await replaceAll(firstData(dateOf(new Date())));
  else await refreshDoses();
  navigator.storage?.persist?.().catch(() => {}); // asks the phone not to clear the data
}

export type Change = { [T in Table]?: Data[T] } & { dropDoses?: string[]; dropEntries?: string[] };

/** Saves related changes together: either all of them are stored or none are. */
export async function commit(c: Change): Promise<void> {
  const touched = TABLES.filter((t) => c[t]?.length || (t === 'doses' && c.dropDoses?.length) || (t === 'entries' && c.dropEntries?.length));
  if (!touched.length) return;
  const next = { ...data } as Record<Table, any[]>;
  for (const t of touched) {
    const k = keyOf(t), put = new Map((c[t] ?? []).map((r: any) => [r[k], r]));
    const drop = new Set(t === 'doses' ? c.dropDoses : t === 'entries' ? c.dropEntries : []);
    next[t] = next[t].filter((r) => !drop.has(r[k])).map((r) => { const n = put.get(r[k]); put.delete(r[k]); return n ?? r; }).concat([...put.values()]);
  }
  data = next as unknown as Data;
  listeners.forEach((f) => f());
  try {
    const tx = db.transaction(touched, 'readwrite'), done = finish(tx);
    for (const t of touched) {
      const s = tx.objectStore(t);
      if (t === 'doses') c.dropDoses?.forEach((id) => s.delete(id));
      if (t === 'entries') c.dropEntries?.forEach((id) => s.delete(id));
      c[t]?.forEach((r) => s.put(r));
    }
    await done;
  } catch (e) {
    // Show what is really stored, not what we hoped was.
    try { data = await readAll(); listeners.forEach((f) => f()); } catch { /* reported below */ }
    onError(e);
    throw e;
  }
}

export async function replaceAll(d: Data) {
  const tx = db.transaction(TABLES, 'readwrite'), done = finish(tx);
  for (const t of TABLES) {
    const s = tx.objectStore(t);
    s.clear();
    d[t].forEach((r) => s.put(r));
  }
  await done;
  data = d;
  listeners.forEach((f) => f());
  await refreshDoses();
}

export const refreshDoses = () => commit(createDueDoses(data, dateOf(new Date())));
export const getData = () => data;
export const subscribe = (f: () => void) => { listeners.add(f); };
export const useData = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, getData);

/** Undoes adding stock, from whatever the stock is now, in case doses were marked in between. */
export function takeBack(medId: string, n: number) {
  const m = data.meds.find((x) => x.id === medId);
  if (m) commit({ meds: [{ ...m, stock: Math.max(0, tidy(m.stock - n)) }] }).catch(() => {});
}
