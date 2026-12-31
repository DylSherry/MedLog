import { expect, it } from 'vitest';
import { type Data, type Med, addExtra, addOneOff, createDueDoses, firstData, makeBackup, markDose, readBackup } from '../src/logic';
import { asLocked, lock, newLock, unlock } from '../src/locked';
import { readCode } from '../src/link';
import { reminders } from '../src/reminders';

const T = '2026-12-24', now = new Date(2026, 11, 24, 9, 0).getTime();
const med = (o: Partial<Med> = {}): Med => ({ id: 'm', name: 'Secretium', dose: 1, unit: 'tablet', stock: 30, lowAt: 7, start: T, through: '2026-12-23', schedule: { type: 'daily', times: ['08:00', '20:00'] }, ...o });
const data = (...meds: Med[]): Data => { const d = { ...firstData(T), meds }, c = createDueDoses(d, T); return { ...d, meds: c.meds, doses: c.doses }; };
const at = (n: number) => { const d = new Date(n); return `${d.getDate()}/${d.getMonth() + 1} ${String(d.getHours()).padStart(2, '0')}:00`; };

it('sends one reminder per time, from now on, for 60 days', () => {
  const r = reminders(data(med(), med({ id: 'n' })), T, now, false);
  expect(r.slice(0, 3).map((x) => at(x.at))).toEqual(['24/12 20:00', '25/12 08:00', '25/12 20:00']);
  expect(r).toHaveLength(1 + 60 * 2);
});
it('never includes names or anything else about her', () => {
  expect(JSON.stringify(reminders(data(med()), T, now, true))).not.toMatch(/Secretium|tablet/);
});
it('leaves out doses already marked, days off and removed medication', () => {
  let d = data(med());
  const c = markDose(d, `m|${T}|20:00`, 'taken');
  d = { ...d, meds: c.meds, doses: d.doses.map((x) => c.doses.find((y) => y.id === x.id) ?? x) };
  const e = addExtra(d, 'm', 1, T, '08:30', 'k');
  d = { ...d, doses: [...d.doses, ...e.doses] };
  expect(at(reminders(d, T, now, false)[0]!.at)).toBe('25/12 08:00');
  const cyc = data(med({ schedule: { type: 'cycle', times: ['08:00'], on: 2, off: 1 } }));
  expect(reminders(cyc, T, now, false).slice(0, 3).map((x) => at(x.at))).toEqual(['25/12 08:00', '27/12 08:00', '28/12 08:00']);
  expect(reminders(data(med({ removed: true })), T, now, true)).toEqual([]);
});
it('as-needed doses never cause reminders', () => {
  const d = data(med()), c = addOneOff(d, 'Painkiller', 1, 'tablet', T, '08:30', 'k');
  expect(reminders({ ...d, doses: [...d.doses, ...c.doses], settings: c.settings }, T, now, true)).toEqual(reminders(d, T, now, true));
});
it('warns once, on the day a week is left, however often it is taken', () => {
  const s = (m: Med, on = true) => reminders(data(m), T, now, on).filter((x) => x.kind === 'stock').map((x) => at(x.at));
  expect(s(med({ stock: 11, schedule: { type: 'daily', times: ['20:00'] } }))).toEqual(['27/12 10:00']); // lasts until 3 January
  expect(s(med({ stock: 22 }))).toEqual(['27/12 10:00']); // twice a day, same day
  expect(s(med({ stock: 11, lowDays: 3, schedule: { type: 'daily', times: ['20:00'] } }))).toEqual(['31/12 10:00']);
  expect(s(med({ stock: 5 }))).toEqual([]); // already low, and shown in the app
  expect(s(med({ stock: 21 }), false)).toEqual([]);
});

it('locked backups open only with the right password', async () => {
  const text = JSON.stringify(makeBackup({ ...data(med()), entries: [{ date: T, text: 'Private é 💜' }] }, T)), l = await newLock('correct horse battery');
  const f = asLocked(JSON.stringify(await lock(text, l)))!;
  expect(JSON.stringify(f)).not.toMatch(/Private|Secretium/);
  expect(await unlock(f, 'correct horse battery')).toBe(text);
  expect(readBackup(await unlock(f, l)).data.entries).toHaveLength(1);
  await expect(unlock(f, 'wrong password')).rejects.toThrow(/doesn't open/);
  await expect(unlock({ ...f, data: f.data.slice(0, -8) + 'AAAAAAA=' }, l)).rejects.toThrow();
  expect((await lock(text, l)).iv).not.toBe(f.iv);
  expect(asLocked(text)).toBeNull();
}, 20000);

it('reads connection codes and refuses other addresses', () => {
  const code = (u: string, t = 'a'.repeat(43)) => `medlog1.${btoa(JSON.stringify({ u, t })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')}`;
  expect(readCode(` ${code('https://pi.tail1.ts.net:8443')}\n`)).toEqual({ url: 'https://pi.tail1.ts.net:8443', token: 'a'.repeat(43) });
  for (const c of ['', 'hello', code('http://pi.tail1.ts.net'), code('https://evil.example'), code('https://pi.ts.net.evil.example'), code('https://pi.a.ts.net', 'x')]) expect(() => readCode(c)).toThrow(/isn't right/);
});
