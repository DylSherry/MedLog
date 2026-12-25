/** Finding and installing new versions from Settings. The app also updates itself in the background: see main.tsx. */

/** True when version a is newer than b, comparing number by number, so 1.10.0 is newer than 1.9.0. */
export function newer(a: string, b: string): boolean {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/** The newer version that's online, or null when this one is the latest. */
export async function findUpdate(): Promise<string | null> {
  let v: unknown;
  try {
    const r = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (r.ok) v = (await r.json() as { version?: unknown }).version;
  } catch { /* reported below */ }
  if (typeof v !== 'string' || !/^\d+\.\d+\.\d+$/.test(v)) throw new Error(navigator.onLine ? "Couldn't check for updates. Please try again." : "You're offline. Connect to the internet and try again.");
  return newer(v, __VERSION__) ? v : null;
}

const until = (w: ServiceWorker, states: ServiceWorkerState[]) => new Promise<void>((done, fail) => {
  const t = setTimeout(() => fail(new Error()), 60000);
  const look = () => { if (states.includes(w.state)) { clearTimeout(t); done(); } else if (w.state === 'redundant') { clearTimeout(t); fail(new Error()); } };
  w.addEventListener('statechange', look);
  look();
});

/** Downloads the whole new version first, then switches to it. If anything fails, this version keeps working. */
export async function installUpdate(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg!.update();
    const w = reg!.installing ?? reg!.waiting;
    if (!w) throw new Error();
    await until(w, ['installed', 'activating', 'activated']);
    w.postMessage({ type: 'SKIP_WAITING' });
    await until(w, ['activated']);
  } catch { throw new Error("The update didn't download. Your data is safe. Try again in a few minutes."); }
  location.reload();
}
