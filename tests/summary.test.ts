import { expect, it } from 'vitest';
import { type Data, addDays, addOneOff, createDueDoses, firstData, markDoses } from '../src/logic';
import { widthOf, wrap } from '../src/pdf';
import { summaryPdf } from '../src/summary';

const T = '2026-12-31', FROM = addDays(T, -29), ALL = { meds: true, doses: true, mood: true, water: true, notes: true };
function make(): Data {
  let d: Data = { ...firstData(FROM), meds: [{ id: 'm', name: 'Iron (Ferrous) \\ é', dose: 1, unit: 'tablet', stock: 30, lowAt: 7, note: 'With food', start: FROM, through: addDays(FROM, -1), schedule: { type: 'daily', times: ['08:00'] } }] };
  const c = createDueDoses(d, T); d = { ...d, meds: c.meds, doses: c.doses };
  const k = markDoses(d, d.doses.slice(0, 29).map((x, i) => ({ id: x.id, state: i < 3 ? 'missed' as const : 'taken' as const })));
  d = { ...d, doses: d.doses.map((x) => k.doses.find((y) => y.id === x.id) ?? x) };
  d = { ...d, doses: [...d.doses, ...addOneOff(d, 'Painkiller', 1, 'tablet', T, '09:00', 'k').doses], water: [{ date: T, ml: 1500 }], entries: [{ date: T, text: 'Secret diary 🙂' }] };
  return { ...d, checkins: [{ date: T, answers: { feel: ['good'], symptoms: ['headache'] }, levels: { symptoms: { headache: 4 } } }, { date: addDays(T, -1), answers: { symptoms: ['headache'] }, levels: { symptoms: { headache: 2 } } }] };
}
const read = (b: Uint8Array) => [...new TextDecoder('latin1').decode(b).matchAll(/<([0-9a-f]*)> Tj/g)].map((m) => m[1]!.replace(/../g, (h) => String.fromCharCode(parseInt(h, 16)))).join('|');

it('counts exactly what was logged', () => {
  const t = read(summaryPdf(make(), FROM, T, T, ALL, () => 'Every day at 08:00').bytes);
  for (const x of ['26 of 29 (90%)', 'With food', 'Painkiller', '3 of 5', '4 of 5', 'Headache', '2 (100%)', 'Average 1.5 L a day', 'Secret diary', 'Iron (Ferrous) \\ é']) expect(t).toContain(x);
});
it('leaves out what she turns off', () => {
  const t = read(summaryPdf(make(), FROM, T, T, { ...ALL, notes: false, mood: false }, () => 'x').bytes);
  expect(t).not.toMatch(/Secret diary|Headache/);
});
it('goes over several pages when it has to, and points every reference at the right place', () => {
  const d = { ...make(), entries: Array.from({ length: 30 }, (_, i) => ({ date: addDays(FROM, i), text: 'A long day with a lot to say about it. '.repeat(20) })) }, r = summaryPdf(d, FROM, T, T, ALL, () => 'x'), s = new TextDecoder('latin1').decode(r.bytes);
  expect(r.pages).toBeGreaterThan(3);
  const at = +/startxref\n(\d+)/.exec(s)![1]!; expect(s.slice(at, at + 4)).toBe('xref');
  [...s.slice(at).matchAll(/(\d{10}) 00000 n/g)].forEach((m, i) => expect(s.slice(+m[1]!).startsWith(`${i + 1} 0 obj`)).toBe(true));
});
it('wraps text to fit, and splits words that never would', () => {
  for (const l of [...wrap('some words that need more than one line', 60, 10), ...wrap('x'.repeat(80), 60, 10)]) expect(widthOf(l, 10)).toBeLessThanOrEqual(60);
  expect(wrap('x'.repeat(80), 60, 10).join('')).toBe('x'.repeat(80));
});
