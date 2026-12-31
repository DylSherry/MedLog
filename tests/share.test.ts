import { describe, expect, it } from 'vitest';
import { type Data, type Med, addDays, addExtra, addOneOff, createDueDoses, firstData, markDose, saveMed } from '../src/logic';
import { newShareKey, seal, unseal } from '../src/locked';
import { readCode } from '../src/link';
import { buyAlerts, isBought, isShare, shareOf } from '../src/share';

const T = '2026-12-25', at = (d: string, h = 9) => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8), h).getTime(), now = at(T, 12);
const med = (o: Partial<Med> = {}): Med => ({ id: 'm', name: 'Iron', dose: 1, unit: 'tablet', stock: 30, lowAt: 7, start: T, through: addDays(T, -1), schedule: { type: 'daily', times: ['08:00'] }, ...o });
const data = (...meds: Med[]): Data => { const d = { ...firstData(T), meds }, c = createDueDoses(d, T); return { ...d, meds: c.meds, doses: c.doses }; };

describe('what the family sees', () => {
  it('is stock and scheduled doses, and nothing private', () => {
    let d = data(med(), med({ id: 'h', name: 'Secretium', hidden: true }), med({ id: 'r', name: 'Oldium', removed: true }));
    const one = addOneOff(d, 'Painkiller', 1, 'tablet', T, '09:00', 'k'), ex = addExtra(d, 'm', 1, T, '10:00', 'k');
    d = { ...d, doses: [...d.doses, ...one.doses, ...ex.doses], settings: [{ ...one.settings[0]!, name: 'Sam' }], entries: [{ date: T, text: 'Diary words' }], checkins: [{ date: T, answers: { symptoms: ['nausea'] }, levels: { symptoms: { nausea: 4 } } }], water: [{ date: T, ml: 1234 }] };
    const s = shareOf(d, T, now);
    expect(Object.keys(s).sort()).toEqual(['at', 'date', 'doses', 'meds', 'name', 'v']);
    expect(s.meds.map((m) => m.name)).toEqual(['Iron']);
    expect(s.doses).toEqual([{ time: '08:00', name: 'Iron', units: 1, unit: 'tablet', state: 'unmarked' }]);
    expect(JSON.stringify(s)).not.toMatch(/Secretium|Oldium|Painkiller|Diary|nausea|1234/);
    expect(isShare(JSON.parse(JSON.stringify(s)))).toBe(true);
  });
  it('says how much 30 days need, but never her notes', () => {
    const s = shareOf(data(med({ dose: 2, note: 'Private words' })), T, now);
    expect(s.meds[0]!.need).toBe(60);
    expect(s.meds[0]!.days).toBe(30);
    expect(shareOf(data(med({ supply: 28 })), T, now).meds[0]).toMatchObject({ need: 28, days: 28 });
    expect(JSON.stringify(s)).not.toMatch(/Private words/);
  });
  it('a hidden medicine stays hidden after an edit, and causes no alerts', () => {
    const d = data(med({ hidden: true, stock: 2 }));
    expect(saveMed(d, { ...d.meds[0]!, dose: 2 }, T, '12:00').meds[0]!.hidden).toBe(true);
    expect(buyAlerts(d, T, now, {}).at).toEqual([]);
  });
  it('is locked: only the key in the code opens it', async () => {
    const k = newShareKey(), x = await seal(shareOf(data(med()), T, now), k);
    expect(JSON.stringify(x)).not.toMatch(/Iron/);
    expect(isShare(await unseal(x, k))).toBe(true);
    await expect(unseal(x, newShareKey())).rejects.toThrow();
  });
  it('checks what was bought before trusting it', () => {
    const b = { medId: 'm', name: 'Iron', unit: 'tablet', n: 30, at: now };
    expect(isBought(b)).toBe(true);
    for (const n of [0, -5, 1e9, NaN, '30']) expect(isBought({ ...b, n })).toBe(false);
  });
});

describe('buying alerts', () => {
  it('come at 09:00 a week before', () => {
    const d = data(med({ stock: 20 })); // today plus 19 more days: buy by 13 January
    expect(buyAlerts(d, T, now, {}).at).toEqual([at('2027-01-06')]);
  });
  it('come the next morning when it is already closer, and only once', () => {
    const d = data(med({ stock: 5 })), a = buyAlerts(d, T, now, {}), next = at(addDays(T, 1));
    expect(a.at).toEqual([next]);
    expect(buyAlerts(d, T, now + 60_000, a.planned).at).toEqual([next]);
    expect(buyAlerts(d, addDays(T, 1), next + 1000, a.planned).at).toEqual([]);
    expect(buyAlerts(d, addDays(T, 2), next + 864e5, buyAlerts(d, addDays(T, 1), next + 1000, a.planned).planned).at).toEqual([]);
  });
  it('start again after restocking', () => {
    const told = { m: now - 1000 }, full = data(med({ stock: 40 })), a = buyAlerts(full, T, now, told);
    expect(a.at).toHaveLength(1);
    expect(a.at[0]).toBeGreaterThan(now);
  });
  it('move earlier when stock is used faster than planned', () => {
    const later = { m: now + 5 * 864e5 };
    expect(buyAlerts(data(med({ stock: 5 })), T, now, later).at).toEqual([at(addDays(T, 1))]);
  });
  it('do not change when a dose is taken on time', () => {
    const d = data(med({ stock: 20 })), c = markDose(d, `m|${T}|08:00`, 'taken');
    expect(buyAlerts({ ...d, meds: c.meds, doses: c.doses }, T, now, {}).at).toEqual(buyAlerts(d, T, now, {}).at);
  });
});

it('family codes and main codes cannot be mixed up', () => {
  const code = (p: string, o: object) => `${p}.${btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')}`, u = 'https://pi.a.ts.net:8443', t = 'a'.repeat(43), k = newShareKey();
  expect(readCode(code('medfam1', { u, t, k }), 'medfam1')).toEqual({ url: u, token: t, key: k });
  expect(() => readCode(code('medfam1', { u, t }), 'medfam1')).toThrow(/isn't right/);
  expect(() => readCode(code('medfam1', { u, t, k }))).toThrow(/family code/);
  expect(() => readCode(code('medlog1', { u, t }), 'medfam1')).toThrow(/main phone/);
});
