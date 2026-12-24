// Colour themes. Each colour has every shade the app needs, checked for readable text in tests/theme.test.ts.

export interface Shades {
  name: string;
  pri: string; ink: string; med: string; soft: string; // main and accent
  bg: string; track: string; line: string; rest: string; text: string; mut: string; sh: string; // background
}
export const COLOURS = {
  lavender: { name: 'Lavender', pri: '#d6ccf6', ink: '#3d3270', med: '#b3a2ec', soft: '#ece6fa', bg: '#f8f5fc', track: '#efebf6', line: '#eee9f5', rest: '#ded7ec', text: '#332d42', mut: '#6d6682', sh: '80 60 130' },
  sky: { name: 'Sky blue', pri: '#c5def6', ink: '#1f4468', med: '#8db8ea', soft: '#e2eefb', bg: '#f3f8fd', track: '#e6eff8', line: '#e4edf6', rest: '#cfdeed', text: '#27364a', mut: '#56687f', sh: '50 85 130' },
  mint: { name: 'Mint', pri: '#bfe8e0', ink: '#16504a', med: '#7fcdc0', soft: '#dcf3ef', bg: '#f2faf8', track: '#e2f1ee', line: '#e0efec', rest: '#c9e0db', text: '#243b39', mut: '#526b68', sh: '40 100 95' },
  sage: { name: 'Sage green', pri: '#d0e6bf', ink: '#35501f', med: '#9dc77f', soft: '#e6f2db', bg: '#f6faf2', track: '#e9f1e1', line: '#e7efdf', rest: '#d4e0c8', text: '#313b29', mut: '#5f6b54', sh: '75 100 50' },
  butter: { name: 'Butter yellow', pri: '#fae5a6', ink: '#5e4708', med: '#ecc45c', soft: '#fcf1cf', bg: '#fdfaf1', track: '#f6f0df', line: '#f3ecda', rest: '#e6dcc0', text: '#3f3825', mut: '#6d6446', sh: '120 95 40' },
  peach: { name: 'Peach', pri: '#fbd3bd', ink: '#74391a', med: '#f0a77f', soft: '#fde8dc', bg: '#fef8f4', track: '#f8ece4', line: '#f5e8df', rest: '#ead7cb', text: '#44332a', mut: '#765f52', sh: '130 85 55' },
  rose: { name: 'Rose pink', pri: '#f7cddd', ink: '#702c49', med: '#e893b5', soft: '#fce5ed', bg: '#fef6f9', track: '#f7e9ef', line: '#f4e5eb', rest: '#e8d3dc', text: '#432d37', mut: '#785d69', sh: '130 60 90' },
} satisfies Record<string, Shades>;
export const GREY = { name: 'Soft white', bg: '#f7f7f9', track: '#ededf1', line: '#ebebef', rest: '#d9d9df', text: '#2f2f36', mut: '#63636d', sh: '50 50 70' };

export type Colour = keyof typeof COLOURS;
export type Backdrop = Colour | 'grey';
export interface Theme { main: Colour; accent: Colour; bg: Backdrop; each?: boolean }
export type Tab = 'home' | 'log' | 'track' | 'pill' | 'chart';

export const DEFAULT: Theme = { main: 'lavender', accent: 'lavender', bg: 'lavender' };
export const MIXES: [string, Theme][] = [
  ['Lavender', DEFAULT],
  ['Every colour', { main: 'lavender', accent: 'lavender', bg: 'grey', each: true }],
  ['Meadow', { main: 'sage', accent: 'butter', bg: 'sage' }],
  ['Ocean', { main: 'sky', accent: 'mint', bg: 'sky' }],
  ['Sunset', { main: 'peach', accent: 'rose', bg: 'butter' }],
  ['Blossom', { main: 'rose', accent: 'lavender', bg: 'rose' }],
  ['Sunshine', { main: 'butter', accent: 'sky', bg: 'grey' }],
  ['Sorbet', { main: 'mint', accent: 'peach', bg: 'grey' }],
];
/** With "each section" on, every section has its own colour. */
export const SECTION: Record<Tab, Colour> = { home: 'lavender', log: 'butter', track: 'mint', pill: 'peach', chart: 'sky' };

/** Anything unknown, such as a damaged or future value, falls back to lavender. */
export function readTheme(t: unknown): Theme {
  const x = t as Theme | undefined;
  return x && typeof x === 'object' && Object.hasOwn(COLOURS, x.main) && Object.hasOwn(COLOURS, x.accent) && (x.bg === 'grey' || Object.hasOwn(COLOURS, x.bg))
    ? { main: x.main, accent: x.accent, bg: x.bg, ...(x.each === true ? { each: true } : {}) } : DEFAULT;
}
export const sameTheme = (a: Theme, b: Theme) => a.main === b.main && a.accent === b.accent && a.bg === b.bg && !!a.each === !!b.each;

export function themeVars(t: Theme, tab: Tab): Record<string, string> {
  const m = COLOURS[t.each ? SECTION[tab] : t.main], a = COLOURS[t.each ? SECTION[tab] : t.accent], b = t.bg === 'grey' ? GREY : COLOURS[t.bg];
  // Charts and rings use the same colours in every section, and shift only where the main colour would clash.
  const base: Colour = t.each ? SECTION.home : t.main;
  return {
    '--pri': m.pri, '--priInk': m.ink, '--glow': m.med, '--acc': a.pri, '--accInk': a.ink, '--navOn': a.soft,
    '--bg': b.bg, '--track': b.track, '--line': b.line, '--rest': b.rest, '--ink': b.text, '--mut': b.mut, '--shc': b.sh,
    '--med': COLOURS[base].med,
    '--water': base === 'sky' ? '#7fcdc0' : '#8ccbe8',
    '--mood': base === 'rose' ? '#b3a2ec' : '#eba6c6',
    '--extra': base === 'sage' || base === 'mint' ? '#ecc45c' : '#a9dcc0',
    '--low': base === 'peach' ? '#f5b5c1' : '#f8cbbb', '--lowInk': base === 'peach' ? '#7d2438' : '#7d3d27',
    '--dueHero': m === COLOURS.butter ? '#fffaea' : '#f7e2a8',
  };
}

const KEY = 'theme';
export function applyTheme(t: Theme, tab: Tab = 'home') {
  const v = themeVars(t, tab);
  for (const [k, c] of Object.entries(v)) document.documentElement.style.setProperty(k, c);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', v['--bg']!);
  try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* only used to avoid a flash of lavender on opening */ }
}
export function applySavedTheme() {
  try { applyTheme(readTheme(JSON.parse(localStorage.getItem(KEY) ?? 'null'))); } catch { /* starts in lavender */ }
}
