// Movement in MedLog follows one rule: something moves only when she opens the app or does something,
// it plays once, and it's over in under a second. Nothing moves with Reduce Motion on.
import { useEffect, useRef, useState } from 'react';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Counts from the old value to the new one, and always ends on exactly the new one. */
export function useCount(to: number, { from = to, ms = 650, wait = 0 } = {}) {
  const [now, set] = useState(from), at = useRef(from);
  useEffect(() => {
    const a = at.current;
    if (a === to) return;
    const show = (n: number) => { at.current = n; set(n); };
    if (calm()) { show(to); return; }
    const t0 = performance.now() + wait;
    let f = requestAnimationFrame(function step() {
      const p = Math.min(1, Math.max(0, (performance.now() - t0) / ms));
      show(p === 1 ? to : a + (to - a) * (1 - (1 - p) ** 3));
      if (p < 1) f = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(f);
  }, [to]);
  return now;
}

/** True once something turns on while she's looking at it, not when it was already on. */
export function useJust(on: boolean, key = '') {
  const [s, set] = useState({ key, on, just: false });
  if (s.key !== key) set({ key, on, just: false });
  else if (s.on !== on) set({ key, on, just: on });
  return s.key === key && on && (s.just || !s.on);
}
