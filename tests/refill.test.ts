import { describe, expect, it } from 'vitest';
import { addDays, refillDays } from '../src/logic';

const T = '2026-12-31', x = (name: string, by: string | null) => ({ name, by });
const plan = (...l: ReturnType<typeof x>[]) => refillDays(l, T).map((g) => [g.day, g.items.map((i) => i.name).join('')]);

describe('refill days', () => {
  it('are 3 days before the first one runs out, with everything within 5 days of it', () => {
    expect(plan(x('D', '2027-01-24'), x('C', '2027-01-15'), x('A', '2027-01-10'), x('B', '2027-01-12'))).toEqual([['2027-01-07', 'ABC'], ['2027-01-21', 'D']]);
  });
  it('count the 5 days from the first one, not from each other', () => {
    expect(plan(x('A', '2027-01-10'), x('B', '2027-01-15'), x('C', '2027-01-16'), x('D', '2027-01-20'))).toEqual([['2027-01-07', 'AB'], ['2027-01-13', 'CD']]);
  });
  it('are today when something is needed sooner than 3 days, or already needed', () => {
    expect(plan(x('A', T))).toEqual([[T, 'A']]);
    expect(plan(x('A', addDays(T, 2)), x('B', addDays(T, 7)), x('C', addDays(T, 8)))).toEqual([[T, 'AB'], [addDays(T, 5), 'C']]);
    expect(plan(x('A', addDays(T, -9)), x('B', addDays(T, 5)))).toEqual([[T, 'AB']]);
  });
  it('leave out what will last for years, and nothing ever runs out before its day', () => {
    expect(plan(x('A', null))).toEqual([]);
    const many = Array.from({ length: 60 }, (_, i) => x(`m${i}`, addDays(T, (i * 37) % 90))), days = refillDays(many, T);
    expect(days.flatMap((d) => d.items)).toHaveLength(60);
    for (const d of days) for (const i of d.items) expect(d.day <= i.by!).toBe(true);
  });
});
