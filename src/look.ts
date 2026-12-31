// Dark mode and text size. Both follow the phone unless she chooses otherwise.
import { useLayoutEffect, useSyncExternalStore } from 'react';
import type { Settings } from './logic';
import { type Tab, applyTheme, readTheme, rememberLook, savedLook } from './theme';

const evening = matchMedia('(prefers-color-scheme: dark)');
const SIZES: Record<string, number> = { normal: 1, large: 1.15, larger: 1.3 };

/** The phone's own text size. iPhone's body text is 17px at its normal setting. Other phones scale text by themselves. */
function phoneText(): number {
  if (!CSS.supports('font', '-apple-system-body')) return 1;
  const x = document.createElement('span');
  x.style.cssText = 'font:-apple-system-body;position:absolute;visibility:hidden';
  document.documentElement.append(x);
  const n = parseFloat(getComputedStyle(x).fontSize) / 17;
  x.remove();
  return n > 0 ? Math.max(0.9, Math.min(1.4, n)) : 1;
}
const isDark = (look?: string) => (look ? look === 'dark' : evening.matches);
function apply(theme: unknown, tab: Tab, look?: string, text?: string) {
  applyTheme(readTheme(theme), tab, isDark(look));
  document.documentElement.style.setProperty('--ts', String(SIZES[text ?? ''] ?? phoneText()));
}
export function applySavedLook() { const x = savedLook(); apply(x.theme, 'home', x.look, x.text); }

let turn = 0; // goes up when the phone switches to dark, or comes back from its settings
const watch = (f: () => void) => {
  const g = () => { if (!document.hidden) { turn++; f(); } };
  evening.addEventListener('change', g); document.addEventListener('visibilitychange', g);
  return () => { evening.removeEventListener('change', g); document.removeEventListener('visibilitychange', g); };
};
export function useLook(s: Settings, tab: Tab) {
  const n = useSyncExternalStore(watch, () => turn);
  useLayoutEffect(() => {
    apply(s.theme, tab, s.look, s.text);
    rememberLook({ theme: readTheme(s.theme), look: s.look, text: s.text });
  }, [s.theme, s.look, s.text, tab, n]);
}
