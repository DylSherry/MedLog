import { expect, it } from 'vitest';
import { COLOURS, DEFAULT, GREY, MIXES, type Backdrop, type Colour, type Tab, readTheme, themeVars } from '../src/theme';

const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };

it('text is readable in every combination', () => {
  const names = Object.keys(COLOURS) as Colour[], poor: string[] = [];
  for (const main of names) for (const accent of names) for (const bg of ['grey', ...names] as Backdrop[]) for (const each of [false, true]) for (const tab of ['home', 'log', 'track', 'pill', 'chart'] as Tab[]) {
    const v = themeVars({ main, accent, bg, each }, tab);
    for (const [f, b] of [['--priInk', '--pri'], ['--accInk', '--acc'], ['--accInk', '--navOn'], ['--priInk', '--bg'], ['--ink', '--bg'], ['--ink', '--track'], ['--mut', '--bg'], ['--mut', '--track'], ['--lowInk', '--low'], ['--pri', '--priInk']] as const)
      if (contrast(v[f]!, v[b]!) < 4.5) poor.push(`${main}/${accent}/${bg} ${f} on ${b} ${contrast(v[f]!, v[b]!).toFixed(2)}`);
    for (const f of ['--ink', '--mut', '--lowInk', '--priInk']) if (contrast(v[f]!, '#ffffff') < 4.5) poor.push(`${bg} ${f} on card`);
    if (contrast('#6c5414', v['--dueHero']!) < 4.5) poor.push('due tag');
  }
  expect([...new Set(poor)]).toEqual([]);
});

it('lavender is exactly the original design', () => {
  expect(themeVars(DEFAULT, 'home')).toMatchObject({ '--pri': '#d6ccf6', '--acc': '#d6ccf6', '--navOn': '#ece6fa', '--bg': '#f8f5fc', '--med': '#b3a2ec', '--water': '#8ccbe8', '--low': '#f8cbbb' });
});

it('keeps chart colours the same in every section', () => {
  const t = MIXES[1]![1];
  for (const k of ['--med', '--water', '--mood', '--low', '--extra']) expect(themeVars(t, 'chart')[k]).toBe(themeVars(t, 'home')[k]);
});

it('falls back to lavender for anything it does not know', () => {
  for (const x of [undefined, null, 'x', {}, { main: 'neon', accent: 'sky', bg: 'sky' }, { main: 'toString', accent: 'sky', bg: 'sky' }]) expect(readTheme(x)).toEqual(DEFAULT);
  expect(readTheme({ main: 'sky', accent: 'mint', bg: 'grey' })).toEqual({ main: 'sky', accent: 'mint', bg: 'grey' });
  expect(GREY.name).toBeTruthy();
});
