import { describe, expect, it } from 'vitest';
import { type Data, type Med, type Pause, addDays, createDueDoses, firstData, isDue, isLow, isPaused, lowAtRestart, makeBackup, markDose, needFor, readBackup, refillBy, restartingSoon, saveMed, setPause } from '../src/logic';
import { reminders } from '../src/reminders';
import { buyAlerts, isShare, shareOf } from '../src/share';

const T = '2027-01-01', D = (n: number) => addDays(T, n), ms = (d: string, h = 9) => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8), h).getTime();
const med = (o: Partial<Med> = {}): Med => ({ id: 'm', name: 'Iron', dose: 1, unit: 'tablet', stock: 30, lowAt: 7, start: D(-30), through: D(-1), schedule: { type: 'daily', times: ['08:00', '20:00'] }, ...o });
type Change = { meds?: Med[]; doses?: Data['doses']; dropDoses?: string[] };
const put = (d: Data, c: Change): Data => ({
  ...d, meds: d.meds.map((m) => c.meds?.find((x) => x.id === m.id) ?? m),
  doses: [...d.doses.filter((x) => !c.dropDoses?.includes(x.id) && !c.doses?.some((y) => y.id === x.id)), ...(c.doses ?? [])],
});
const data = (m = med()) => { const d = { ...firstData(T), meds: [m] }; return put(d, createDueDoses(d, T)); };
const pause = (d: Data, p: Pause | null, today = T, now = '12:00') => put(d, setPause(d, 'm', p, today, now));
const open = (d: Data, day: string) => put(d, createDueDoses(d, day));
const on = (d: Data, day: string) => d.doses.filter((x) => x.date === day).map((x) => `${x.time} ${x.state}`).sort();

describe('a pause', () => {
  it("drops today's unmarked doses, keeps marked ones, and leaves stock and history alone", () => {
    let d = data();
    d = pause(put(d, markDose(d, `m|${T}|08:00`, 'taken')), { from: T, until: D(30) });
    expect(on(d, T)).toEqual(['08:00 taken']);
    expect(d.meds[0]!.stock).toBe(29);
  });
  it('can start later, and today carries on as normal', () => {
    const d = open(pause(data(), { from: D(2) }), D(4));
    expect([0, 1, 2, 3, 4].map((n) => on(d, D(n)).length)).toEqual([2, 2, 0, 0, 0]);
  });
  it('makes no doses while it lasts and restarts by itself, even if the app stayed closed', () => {
    for (const steps of [[12], [3, 9, 10, 12], [10, 12]]) {
      let d = pause(data(), { from: T, until: D(10) });
      for (const n of steps) d = open(d, D(n));
      expect(Array.from({ length: 13 }, (_, n) => on(d, D(n)).length)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2, 2]);
      expect(d.doses.every((x) => x.state === 'unmarked')).toBe(true); // never marked missed
      expect(d.meds[0]!.pause).toBeUndefined();
      expect(d.meds[0]!.stock).toBe(30);
    }
  });
  it('without an end stays until she resumes, then only later doses today come back', () => {
    let d = open(pause(data(), { from: T }), D(100));
    expect(d.doses).toEqual([]);
    d = pause(d, null, D(100), '12:00');
    expect(on(d, D(100))).toEqual(['20:00 unmarked']);
    expect(isPaused(d.meds[0]!, D(100))).toBe(false);
  });
  it('makes cycles count again from the day back, opened daily or not', () => {
    for (const schedule of [{ type: 'cycle', times: ['08:00'], on: 2, off: 1 }, { type: 'interval', times: ['08:00'], every: 3 }] as Med['schedule'][]) {
      const want = schedule.type === 'cycle' ? [10, 11, 13, 14] : [10, 13];
      const p = pause(data(med({ schedule })), { from: D(1), until: D(10) });
      expect(Array.from({ length: 15 }, (_, n) => n).filter((n) => n > 0 && isDue(p.meds[0]!, D(n)))).toEqual(want);
      for (const steps of [[14], [1, 5, 10, 11, 12, 13, 14]]) {
        let d = p;
        for (const n of steps) d = open(d, D(n));
        expect([...new Set(d.doses.map((x) => x.date))].filter((x) => x > T).sort()).toEqual(want.map(D));
      }
      const r = pause(open(pause(data(med({ schedule })), { from: D(1) }), D(5)), null, D(5), '07:00');
      expect(on(r, D(5))).toEqual(['08:00 unmarked']);
    }
  });
  it('cancelled before it starts changes nothing', () => {
    const d = data(med({ schedule: { type: 'cycle', times: ['20:00'], on: 2, off: 1 } }));
    expect(pause(pause(d, { from: D(5), until: D(9) }), null).meds).toEqual(d.meds);
  });
  it('survives editing the medicine', () => {
    const d = pause(data(), { from: T, until: D(9) });
    expect(saveMed(d, { ...d.meds[0]!, dose: 2 }, T, '06:00').doses).toEqual([]);
  });
});

describe('stock during a pause', () => {
  const p = (pause: Pause, o: Partial<Med> = {}) => { const d = data(med({ schedule: { type: 'daily', times: ['20:00'] }, ...o })); return put(d, setPause(d, 'm', pause, T, '12:00')); };
  const by = (d: Data) => refillBy(d, d.meds[0]!, T), low = (d: Data) => isLow(d, d.meds[0]!, T);
  it('lasts longer by exactly the days off', () => {
    expect(by(p({ from: T, until: D(60) }, { stock: 10 }))).toBe(D(69));
    expect(by(p({ from: D(3), until: D(20) }, { stock: 5 }))).toBe(D(21));
  });
  it('is needed again by the day before she restarts when there is none left', () => {
    expect(by(p({ from: T, until: D(60) }, { stock: 0 }))).toBe(D(59));
    expect(low(p({ from: T, until: D(60) }, { stock: 0 }))).toBe(false);
    expect(low(p({ from: T, until: D(6) }, { stock: 0 }))).toBe(true);
  });
  it('with no end needs nothing', () => {
    const d = p({ from: T }, { stock: 0 });
    expect([by(d), low(d)]).toEqual([null, false]);
    expect(buyAlerts(d, T, ms(T), {}).at).toEqual([]);
  });
  it('still buys a whole refill', () => {
    expect(needFor(p({ from: D(12), until: D(40) }).meds[0]!, D(10))).toBe(30);
    expect(needFor(p({ from: T, until: D(40) }, { supply: 28 }).meds[0]!, D(39))).toBe(28);
  });
  it('tells her a week before it restarts, and not sooner', () => {
    const d = p({ from: T, until: D(20) }), seen = Array.from({ length: 21 }, (_, n) => n).filter((n) => restartingSoon(d, D(n)).length);
    expect(seen).toEqual([13, 14, 15, 16, 17, 18, 19]);
    const short = (stock: number) => { const x = p({ from: T, until: D(20) }, { stock }); return lowAtRestart(x, x.meds[0]!, D(13)); };
    expect([0, 3, 8, 9, 30].map(short)).toEqual([true, true, true, false, false]);
  });
});

it('sends no reminders for days off', () => {
  const r = (p: Pause) => reminders(pause(data(), p), T, ms(T, 12), true).filter((x) => x.kind === 'dose').map((x) => x.at);
  expect(r({ from: T })).toEqual([]);
  expect(r({ from: T, until: D(5) })[0]).toBe(ms(D(5), 8));
  expect(r({ from: D(1), until: D(5) }).slice(0, 2)).toEqual([ms(T, 20), ms(D(5), 8)]);
});

it('family sees only that it is paused and until when, and a hidden one stays hidden', () => {
  const s = (p: Pause, o = {}) => shareOf(pause(data(med(o)), p), T, 1);
  expect(s({ from: T, until: D(40) }).meds[0]).toMatchObject({ paused: { until: D(40) } });
  expect(s({ from: T }).meds[0]).toMatchObject({ paused: {}, buyBy: null });
  expect(s({ from: D(3) }).meds[0]).not.toHaveProperty('paused');
  expect(s({ from: T }).doses).toEqual([]);
  expect(s({ from: T }, { hidden: true }).meds).toEqual([]);
  expect(isShare(JSON.parse(JSON.stringify(s({ from: T, until: D(40) }))))).toBe(true);
});

it('is kept in backups, and a broken one is refused', () => {
  const file = (p: Pause) => JSON.stringify(makeBackup(pause(data(), p), T));
  for (const p of [{ from: T }, { from: T, until: D(9) }]) expect(readBackup(file(p)).data.meds[0]!.pause).toEqual(p);
  for (const p of [{ from: 'soon' }, { from: T, until: T }, { from: T, until: 'later' }]) expect(() => readBackup(file(p))).toThrow('damaged');
});
