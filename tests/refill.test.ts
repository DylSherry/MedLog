import { describe, expect, it } from 'vitest';
import { type Data, type Med, addDays, firstData, isLow, lowDaysOf, needFor, readBackup, makeBackup, refillDays, topic } from '../src/logic';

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

const med = (o: Partial<Med> = {}): Med => ({ id: 'm', name: 'Iron', dose: 1, unit: 'tablet', stock: 30, lowAt: 7, start: T, through: T, schedule: { type: 'daily', times: ['08:00'] }, ...o });
const data = (m: Med): Data => ({ ...firstData(T), meds: [m] });
const low = (o: Partial<Med>) => { const m = med(o); return isLow(data(m), m, T); };

describe('running low', () => {
  it('goes by days left, not by the number of tablets', () => {
    const four = { dose: 2, schedule: { type: 'daily' as const, times: ['08:00', '20:00'] } };
    expect(low({ stock: 9, ...four })).toBe(true); // two days, though more than 7 tablets
    expect(low({ stock: 28, ...four })).toBe(true); // a week
    expect(low({ stock: 32, ...four })).toBe(false);
    expect(low({ stock: 3, schedule: { type: 'interval', times: ['08:00'], every: 30 } })).toBe(false); // months
    expect(low({ stock: 0, schedule: { type: 'interval', times: ['08:00'], every: 30 } })).toBe(true);
  });
  it('never warns later than the level she once chose in tablets', () => {
    expect(lowDaysOf(med())).toBe(7);
    expect(lowDaysOf(med({ lowAt: 20 }))).toBe(20);
    expect(lowDaysOf(med({ lowAt: 20, dose: 2 }))).toBe(10);
    expect(lowDaysOf(med({ lowAt: 2 }))).toBe(7);
    expect(lowDaysOf(med({ lowAt: 20, lowDays: 3 }))).toBe(3);
  });
});

it('works out what one refill period uses, in whole units', () => {
  expect(needFor(med(), T)).toBe(30);
  expect(needFor(med({ dose: 2, schedule: { type: 'daily', times: ['08:00', '20:00'] } }), T)).toBe(120);
  expect(needFor(med({ supply: 28 }), T)).toBe(28);
  expect(needFor(med({ supply: 28, schedule: { type: 'weekdays', times: ['08:00'], days: [1, 4] } }), T)).toBe(8);
  expect(needFor(med({ dose: 0.5, schedule: { type: 'interval', times: ['08:00'], every: 2 } }), T)).toBe(8);
  expect(needFor(med({ schedule: { type: 'cycle', times: ['08:00'], on: 2, off: 1 } }), T)).toBe(20);
});

it('backups keep notes, warnings and the usual refill, and old ones still open', () => {
  const m = med({ note: 'With food', lowDays: 10, lastFill: 30, supply: 28 });
  expect(readBackup(JSON.stringify(makeBackup(data(m), T))).data.meds).toEqual([m]);
  expect(readBackup(JSON.stringify(makeBackup(data(med()), T))).data.meds).toEqual([med()]);
  expect(() => readBackup(JSON.stringify(makeBackup(data({ ...med(), note: 5 as never }), T)))).toThrow('damaged');
  expect(() => readBackup(JSON.stringify(makeBackup(data(med({ supply: 0 })), T)))).toThrow('damaged');
});

it('turns questions into headings', () => {
  expect(['How did you feel today?', 'Energy level today?', 'Any symptoms today?', 'Did you nap?'].map(topic)).toEqual(['How you felt', 'Energy level', 'Symptoms', 'Did you nap?']);
});
