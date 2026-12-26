import { describe, expect, it } from 'vitest';
import * as L from '../src/logic';

const T = '2026-12-24'; // a Thursday
const med = (o: Partial<L.Med> = {}): L.Med => ({
  id: 'm', name: 'Iron', dose: 1, unit: 'tablet', stock: 30, lowAt: 7, start: T, through: L.addDays(T, -1),
  schedule: { type: 'daily', times: ['08:00', '18:00'] }, ...o,
});
const data = (...meds: L.Med[]): L.Data => ({ ...L.firstData(T), meds });
/** Applies a change the way the store does. */
const apply = (d: L.Data, c: { meds?: L.Med[]; doses?: L.Dose[]; dropDoses?: string[] }): L.Data => {
  const up = <X extends { id: string }>(a: X[], b: X[] = []) => [...a.filter((x) => !b.some((y) => y.id === x.id)), ...b];
  return { ...d, meds: up(d.meds, c.meds), doses: up(d.doses.filter((x) => !c.dropDoses?.includes(x.id)), c.doses) };
};
const open = (d: L.Data, day = T) => apply(d, L.createDueDoses(d, day));

describe('dates', () => {
  it('crosses months, leap days and clock changes', () => {
    expect(L.addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(L.addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(L.daysBetween('2026-03-01', '2026-04-01')).toBe(31);
    expect(L.weekStart(T)).toBe('2026-12-20');
  });
});

describe('schedules', () => {
  it('daily, weekdays and every X days', () => {
    expect(L.isDue(med(), L.addDays(T, -1))).toBe(false);
    const wd = med({ schedule: { type: 'weekdays', times: ['08:00'], days: [1, 3, 5] } });
    expect(L.range(T, L.addDays(T, 6)).filter((x) => L.isDue(wd, x))).toEqual(['2026-12-25', '2026-12-28', '2026-12-30']);
    const iv = med({ schedule: { type: 'interval', times: ['08:00'], every: 3 } });
    expect(L.range(T, L.addDays(T, 9)).filter((x) => L.isDue(iv, x))).toEqual([T, '2026-12-27', '2026-12-30', '2027-01-02']);
  });
  it('creates missed-out days as unmarked, never missed, and only once', () => {
    let d = open(data(med()));
    d = open(d, L.addDays(T, 2));
    expect(d.doses).toHaveLength(6);
    expect(d.doses.every((x) => x.state === 'unmarked')).toBe(true);
    expect(L.createDueDoses(d, L.addDays(T, 2)).doses).toEqual([]);
    expect(L.createDueDoses(d, T).doses).toEqual([]); // clock moved back
  });
});

describe('marking doses', () => {
  const id = `m|${T}|08:00`;
  it('taken lowers stock once, even on a double tap', () => {
    let d = open(data(med({ dose: 2 })));
    d = apply(d, L.markDose(d, id, 'taken'));
    d = apply(d, L.markDose(d, id, 'taken'));
    expect(d.meds[0]!.stock).toBe(28);
  });
  it('missed leaves stock alone', () => {
    let d = open(data(med()));
    d = apply(d, L.markDose(d, id, 'missed'));
    expect(d.meds[0]!.stock).toBe(30);
  });
  it('changing or undoing a mark gives stock back exactly', () => {
    let d = open(data(med()));
    d = apply(d, L.markDose(d, id, 'taken'));
    d = apply(d, L.markDose(d, id, 'missed'));
    expect(d.meds[0]!.stock).toBe(30);
    d = apply(d, L.markDose(d, id, 'taken'));
    d = apply(d, L.markDose(d, id, 'unmarked'));
    expect(d.meds[0]!.stock).toBe(30);
  });
  it('never goes below zero, and undo does not invent stock', () => {
    let d = open(data(med({ stock: 1, dose: 2 })));
    d = apply(d, L.markDose(d, id, 'taken'));
    expect(d.meds[0]!.stock).toBe(0);
    d = apply(d, L.markDose(d, id, 'unmarked'));
    expect(d.meds[0]!.stock).toBe(1);
  });
  it('handles part tablets', () => {
    let d = open(data(med({ stock: 0.3, dose: 0.1 })));
    d = apply(d, L.markDose(d, id, 'taken'));
    d = apply(d, L.markDose(d, `m|${T}|18:00`, 'taken'));
    expect(d.meds[0]!.stock).toBe(0.1);
  });
  it('uses the dose size from when the dose was due', () => {
    let d = open(data(med()));
    d = apply(d, L.saveMed(d, { ...d.meds[0]!, dose: 3 }, L.addDays(T, 1), '07:00'));
    d = apply(d, L.markDose(d, id, 'taken'));
    expect(d.meds[0]!.stock).toBe(29);
  });
});

describe('adding and editing medication', () => {
  it('skips times that have already passed today', () => {
    const r = L.saveMed(data(), med(), T, '15:00');
    expect(r.doses.map((x) => x.time)).toEqual(['18:00']);
    expect(r.meds[0]!.through).toBe(T);
  });
  it('keeps a due dose when something else is edited', () => {
    const d = open(data(med()));
    const r = L.saveMed(d, { ...d.meds[0]!, stock: 50 }, T, '15:00');
    expect(r.doses.map((x) => x.time)).toEqual(['08:00', '18:00']);
    expect(r.dropDoses).toEqual([]);
  });
  it('does not ask for a taken dose again when its time changes', () => {
    let d = open(data(med()));
    d = apply(d, L.markDose(d, `m|${T}|08:00`, 'taken'));
    d = apply(d, L.saveMed(d, { ...d.meds[0]!, schedule: { type: 'daily', times: ['09:00', '18:00'] } }, T, '08:30'));
    expect(L.dosesOn(d, T).map((x) => [x.time, x.state])).toEqual([['08:00', 'taken'], ['18:00', 'unmarked']]);
  });
  it('moves an unmarked dose to its new time', () => {
    let d = open(data(med()));
    d = apply(d, L.saveMed(d, { ...d.meds[0]!, schedule: { type: 'daily', times: ['08:00', '20:00'] } }, T, '10:00'));
    expect(L.dosesOn(d, T).map((x) => x.time)).toEqual(['08:00', '20:00']);
  });
  it('removing keeps marked history', () => {
    let d = open(data(med()));
    d = apply(d, L.markDose(d, `m|${T}|08:00`, 'taken'));
    d = open(apply(d, L.removeMed(d, 'm')), L.addDays(T, 3));
    expect(d.doses.map((x) => x.time)).toEqual(['08:00']);
  });
});

describe('refill date', () => {
  it('matches a simple countdown', () => {
    const once = med({ stock: 6, schedule: { type: 'daily', times: ['08:00'] } });
    let d = open(data({ ...once, stock: 7 }));
    d = apply(d, L.markDose(d, `m|${T}|08:00`, 'taken')); // 6 left after today's
    expect(L.refillBy(d, d.meds[0]!, T)).toBe('2026-12-30');
  });
  it('counts today, weekdays and intervals', () => {
    let d = open(data(med({ stock: 3 })));
    expect(L.refillBy(d, d.meds[0]!, T)).toBe(T); // 2 today, 1 tomorrow, short by one tomorrow
    const wk = med({ stock: 2, schedule: { type: 'weekdays', times: ['08:00'], days: [1] } });
    d = open(data(wk));
    expect(L.refillBy(d, d.meds[0]!, T)).toBe('2027-01-10'); // Mondays 28 Dec and 4 Jan covered
    d = open(data(med({ stock: 0 })));
    expect(L.refillBy(d, d.meds[0]!, T)).toBe(T);
    d = open(data(med({ stock: 1e5 })));
    expect(L.refillBy(d, d.meds[0]!, T)).toBeNull();
  });
  it('moves later when a dose is missed', () => {
    let d = open(data(med({ stock: 10 })));
    const a = L.refillBy(d, d.meds[0]!, T);
    d = apply(d, L.markDose(d, `m|${T}|08:00`, 'missed'));
    d = apply(d, L.markDose(d, `m|${T}|18:00`, 'missed'));
    expect(L.refillBy(d, d.meds[0]!, T)! > a!).toBe(true);
  });
});

describe('check-ins', () => {
  it('None clears other symptoms and they clear None', () => {
    const d = L.firstData(T), p = d.prompts[2]!;
    const pick = (o: string) => { d.checkins = [L.answer(d, T, p, o)]; return d.checkins[0]!.answers.symptoms; };
    pick('fatigue');
    expect(pick('headache')).toEqual(['fatigue', 'headache']);
    expect(pick('none')).toEqual(['none']);
    expect(pick('nausea')).toEqual(['nausea']);
    expect(L.checkInCount(d, T)).toEqual({ done: 1, of: 3 });
    expect(pick('nausea')).toEqual([]);
    expect(L.checkInCount(d, T).done).toBe(0);
  });
  it('changing the questions does not change past ticks', () => {
    const d = L.firstData(T);
    d.prompts[1]!.until = T;
    d.prompts.push({ id: 'new', text: 'Slept well?', type: 'single', order: 3, from: T, options: [] });
    expect(L.promptsOn(d, L.addDays(T, -1)).map((p) => p.id)).toEqual(['feel', 'energy', 'symptoms']);
    expect(L.promptsOn(d, T).map((p) => p.id)).toEqual(['feel', 'symptoms', 'new']);
  });
});

describe('water', () => {
  it('starts with the 1.2 L bottle as the main one and no goal', () => {
    const s = L.firstData(T).settings[0]!;
    expect(s.bottles.map((b) => L.showMl(b.ml, 'L'))).toEqual(['500 ml', '1 L', '1.2 L']);
    expect(s.bottles.find((b) => b.id === s.mainBottle)!.ml).toBe(1200);
    expect(s.goal).toBeNull();
    expect(L.toMl(1.2, 'L')).toBe(1200);
  });
});

describe('backup', () => {
  const full = () => {
    let d = open(data(med()));
    d = apply(d, L.markDose(d, `m|${T}|08:00`, 'taken'));
    return { ...d, water: [{ date: T, ml: 1200 }], entries: [{ date: T, text: 'Hello' }], checkins: [{ date: T, answers: { feel: ['good'] } }] };
  };
  it('comes back exactly the same', () => {
    const d = full();
    expect(L.readBackup(JSON.stringify(L.makeBackup(d, T))).data).toEqual(d);
  });
  it('rejects anything wrong', () => {
    const bad = (f: (b: any) => void) => { const b: any = JSON.parse(JSON.stringify(L.makeBackup(full(), T))); f(b); return () => L.readBackup(JSON.stringify(b)); };
    expect(() => L.readBackup('nope')).toThrow(/can't be read/);
    expect(() => L.readBackup('null')).toThrow(/isn't a MedLog/);
    expect(bad((b) => { b.app = 'x'; })).toThrow(/isn't a MedLog/);
    expect(bad((b) => { b.schema = 99; })).toThrow(/newer version/);
    expect(bad((b) => { b.data.meds[0].stock = 'lots'; })).toThrow(/damaged/);
    expect(bad((b) => { b.data.meds[0].schedule = { type: 'interval', times: ['08:00'], every: 0 }; })).toThrow(/damaged/);
    expect(bad((b) => { b.data.doses[0].date = '2026-02-31'; })).toThrow(/damaged/);
    expect(bad((b) => { delete b.data.water; })).toThrow(/damaged/);
    expect(bad((b) => { b.data.water.push(b.data.water[0]); })).toThrow(/damaged/);
  });
  it('merging with itself changes nothing', () => {
    const d = full();
    expect(L.mergeData(d, d)).toEqual(d);
  });
  it('merging into a fresh phone brings everything across', () => {
    const d = full(), m = L.mergeData(L.firstData(T), d);
    for (const t of ['meds', 'doses', 'water', 'entries', 'checkins'] as const) expect(m[t]).toEqual(d[t]);
  });
  it('merging keeps what is on the phone and never touches its stock', () => {
    const old = full();
    let now = apply(old, L.markDose(old, `m|${T}|18:00`, 'taken'));
    now = { ...now, water: [{ date: T, ml: 2400 }], entries: [{ date: T, text: 'Newer' }] };
    expect(L.mergeData(now, old)).toEqual(now);
    const m = L.mergeData({ ...now, doses: now.doses.map((x) => ({ ...x, state: 'unmarked' as const, used: 0 })) }, now);
    expect(m.doses.every((x) => x.state === 'taken' && x.used === 0)).toBe(true);
    expect(m.meds[0]!.stock).toBe(28);
  });
});

describe('on and off schedule', () => {
  const m = med({ stock: 6, start: '2026-12-23', schedule: { type: 'cycle', times: ['08:00'], on: 2, off: 1 } });
  it('repeats 2 days on, 1 day off, also when she starts partway through', () => {
    expect(L.range('2026-12-23', '2026-12-31').map((x) => L.isDue(m, x))).toEqual([true, true, false, true, true, false, true, true, false]);
    expect(L.isDue(m, '2026-12-22')).toBe(false);
  });
  it('only creates doses on the days on', () => {
    const d = open(data({ ...m, through: '2026-12-23' }), '2026-12-29');
    expect(d.doses.map((x) => x.date).sort()).toEqual([T, '2026-12-26', '2026-12-27', '2026-12-29']);
  });
  it('works out the refill date over the days off', () => {
    const d = open(data(m)); // 24, 26, 27, 29, 30 Dec and 1 Jan covered; 2 Jan isn't
    expect(L.refillBy(d, d.meds.find((x) => x.id === 'm')!, T)).toBe('2027-01-01');
  });
});

describe('extra doses', () => {
  it('lower stock, leave the schedule alone, and give stock back when removed', () => {
    let d = open(data(med()));
    d = apply(d, L.addExtra(d, 'm', 2, T, '11:00', 'k'));
    d = apply(d, L.addExtra(d, 'm', 2, T, '11:00', 'k')); // the same one again does nothing
    expect(d.meds[0]!.stock).toBe(28);
    const x = d.doses.find((y) => y.extra)!;
    expect(x.state).toBe('taken');
    expect(d.doses.filter((y) => !y.extra && y.state === 'unmarked')).toHaveLength(2);
    d = apply(d, L.removeExtra(d, x.id));
    expect(d.meds[0]!.stock).toBe(30);
    expect(d.doses).toHaveLength(2);
  });
  it('at a scheduled time do not replace or hide that dose, even after an edit', () => {
    let d = open(data(med()));
    d = apply(d, L.addExtra(d, 'm', 1, T, '18:00', 'k'));
    d = apply(d, L.saveMed(d, { ...d.meds[0]!, name: 'Iron plus' }, T, '07:00'));
    expect(L.dosesOn(d, T).filter((x) => !x.extra).map((x) => x.time)).toEqual(['08:00', '18:00']);
    expect(d.doses.filter((x) => x.extra)).toHaveLength(1);
  });
  it('never take stock below zero, or invent any', () => {
    let d = open(data(med({ stock: 1 })));
    d = apply(d, L.addExtra(d, 'm', 2, T, '11:00', 'k'));
    expect(d.meds[0]!.stock).toBe(0);
    d = apply(d, L.removeExtra(d, d.doses.find((x) => x.extra)!.id));
    expect(d.meds[0]!.stock).toBe(1);
  });
  it('cannot remove a scheduled dose by mistake', () => {
    const d = open(data(med()));
    expect(L.removeExtra(d, `m|${T}|08:00`)).toEqual({ meds: [], dropDoses: [] });
  });
});

describe('marking a group', () => {
  it('marks them all in one change and undoes exactly', () => {
    const d = open(data(med(), med({ id: 'n', name: 'Zinc', dose: 2, stock: 10 })));
    const ids = [`m|${T}|08:00`, `n|${T}|08:00`, `m|${T}|18:00`];
    const after = apply(d, L.markDoses(d, ids.map((id) => ({ id, state: 'taken' }))));
    expect(Object.fromEntries(after.meds.map((m) => [m.id, m.stock]))).toEqual({ m: 28, n: 8 });
    const back = apply(after, L.markDoses(after, ids.map((id) => ({ id, state: 'unmarked' }))));
    expect(Object.fromEntries(back.meds.map((m) => [m.id, m.stock]))).toEqual({ m: 30, n: 10 });
  });
});

describe('older backups', () => {
  it('from version 1 still open, and new kinds of data come back the same', () => {
    let d = open(data(med({ schedule: { type: 'cycle', times: ['08:00'], on: 2, off: 1 } })));
    expect(L.readBackup(JSON.stringify({ ...L.makeBackup(open(data(med())), T), schema: 1 })).data.meds).toHaveLength(1);
    d = apply(d, L.addExtra(d, 'm', 1, T, '11:00', 'k'));
    expect(L.readBackup(JSON.stringify(L.makeBackup(d, T))).data).toEqual(d);
    const bad: any = JSON.parse(JSON.stringify(L.makeBackup(d, T)));
    bad.data.meds[0].schedule.off = 0;
    expect(() => L.readBackup(JSON.stringify(bad))).toThrow(/damaged/);
  });
});

describe('as-needed doses', () => {
  const take = (d: L.Data, name: string, date: string, time: string, key: string, units = 2) => {
    const c = L.addOneOff(d, name, units, 'tablet', date, time, key);
    return { ...apply(d, c), settings: c.settings };
  };
  it('never touch stock, the schedule or the day\'s scheduled doses', () => {
    let d = open(data(med()));
    const meds = d.meds;
    d = take(d, ' Painkiller ', T, '09:10', 'a');
    expect(d.meds).toEqual(meds);
    expect(L.dosesOn(d, T).filter((x) => !x.extra)).toHaveLength(2);
    expect(d.doses.find((x) => x.asNeeded)).toMatchObject({ name: 'Painkiller', state: 'taken', extra: true, used: 0 });
    expect(L.createDueDoses(d, L.addDays(T, 1)).doses.every((x) => x.name === 'Iron')).toBe(true);
  });
  it('are remembered once, whatever the capitals, with the latest amount', () => {
    let d = take(open(data(med())), 'Painkiller', T, '09:10', 'a');
    d = take(d, 'painkiller', T, '15:00', 'b', 1);
    expect(d.settings[0]!.oneOffs).toEqual([{ id: 'need-a', name: 'Painkiller', dose: 1, unit: 'tablet' }]);
  });
  it('show the latest time taken, even when logged out of order or after leaving the list', () => {
    let d = take(open(data(med())), 'Painkiller', T, '09:10', 'a');
    d = take(d, 'Painkiller', L.addDays(T, -1), '22:00', 'b');
    d = { ...d, settings: L.forgetOneOff(d, 'need-a').settings };
    expect(d.settings[0]!.oneOffs).toEqual([]);
    expect(L.lastTaken(d, 'PAINKILLER')).toMatchObject({ date: T, time: '09:10' });
    expect(L.lastTaken(d, 'Iron')).toBeUndefined();
    d = take(d, 'Painkiller', T, '12:00', 'c');
    expect(L.oneOffTotals(d.doses)).toMatchObject([{ name: 'Painkiller', times: 3, days: 2, last: { time: '12:00' } }]);
  });
  it('can be removed, and change nothing else', () => {
    const d = open(data(med())), e = take(d, 'Painkiller', T, '09:10', 'a');
    const back = apply(e, L.removeExtra(e, e.doses.find((x) => x.asNeeded)!.id));
    expect(back.doses).toEqual(d.doses);
    expect(back.meds).toEqual(d.meds);
  });
  it('survive a backup and a merge without doubling up', () => {
    const d = take(open(data(med())), 'Painkiller', T, '09:10', 'a');
    expect(L.readBackup(JSON.stringify(L.makeBackup(d, T))).data).toEqual(d);
    expect(L.mergeData(d, d)).toEqual(d);
    const other = take(L.firstData(T), 'painkiller', T, '20:00', 'z'), m = L.mergeData(other, d);
    expect(m.settings[0]!.oneOffs).toHaveLength(1);
    expect(m.doses.filter((x) => x.asNeeded)).toHaveLength(2);
    expect(L.mergeData(L.firstData(T), d).settings[0]!.oneOffs).toHaveLength(1);
    const bad: any = JSON.parse(JSON.stringify(L.makeBackup(d, T)));
    bad.data.settings[0].oneOffs = [{ name: 1 }];
    expect(() => L.readBackup(JSON.stringify(bad))).toThrow(/damaged/);
  });
});

describe('symptom strength', () => {
  const start = () => { const d = L.firstData(T), p = d.prompts[2]!; return { d, p, pick: (o: string) => { d.checkins = [L.answer(d, T, p, o)]; }, rate: (o: string, n: number) => { const c = L.rate(d, T, p.id, o, n); if (c) d.checkins = [c]; return d.checkins[0]?.levels?.symptoms; } }; };
  it('is optional, can change, and clears when tapped again', () => {
    const s = start();
    s.pick('fatigue');
    expect(L.checkInCount(s.d, T).done).toBe(1);
    expect(s.rate('fatigue', 1)).toEqual({ fatigue: 1 });
    expect(s.rate('fatigue', 4)).toEqual({ fatigue: 4 });
    expect(s.rate('fatigue', 4)).toEqual({ fatigue: 4 }); // the same number again keeps it
    expect(s.rate('fatigue', 0)).toBeUndefined(); // 0 clears it
    expect(s.rate('nausea', 3)).toBeUndefined(); // not picked, so nothing to rate
  });
  it('goes when the symptom does, and leaves the others', () => {
    const s = start();
    s.pick('fatigue'); s.pick('nausea'); s.rate('fatigue', 2); s.rate('nausea', 5);
    s.pick('fatigue');
    expect(s.d.checkins[0]!.levels).toEqual({ symptoms: { nausea: 5 } });
    s.d.checkins = [L.answer(s.d, T, s.d.prompts[0]!, 'good')]; // another question keeps it
    expect(s.d.checkins[0]!.levels).toEqual({ symptoms: { nausea: 5 } });
    s.pick('none');
    expect(s.d.checkins[0]!.levels).toBeUndefined();
  });
  it('survives backups and merging', () => {
    const s = start();
    s.pick('nausea'); s.rate('nausea', 3);
    expect(L.readBackup(JSON.stringify(L.makeBackup(s.d, T))).data).toEqual(s.d);
    expect(L.mergeData(s.d, s.d)).toEqual(s.d);
    expect(L.mergeData(L.firstData(T), s.d).checkins).toEqual(s.d.checkins);
    const bad: any = JSON.parse(JSON.stringify(L.makeBackup(s.d, T)));
    bad.data.checkins[0].levels.symptoms.nausea = 9;
    expect(() => L.readBackup(JSON.stringify(bad))).toThrow(/damaged/);
  });
});
