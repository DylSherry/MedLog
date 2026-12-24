// Works out when to remind her. The result holds times only: no names, doses or anything else about her.
import { type Data, addDays, isDue, isLow, tidy } from './logic';

export type Item = { at: number; kind: 'dose'; label: string } | { at: number; kind: 'stock' };
const AHEAD = 60; // days; refreshed every time the app opens

const local = (date: string, time: string) => new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8), +time.slice(0, 2), +time.slice(3)).getTime();

export function reminders(d: Data, today: string, now: number, stockAlerts: boolean): Item[] {
  const slots = new Set<string>(), alerts = new Set<string>(), meds = d.meds.filter((m) => !m.removed);
  for (const x of d.doses) if (x.date === today && x.state === 'unmarked' && !x.extra) slots.add(`${today} ${x.time}`);
  for (const m of meds) {
    let left = m.stock - d.doses.filter((x) => x.medId === m.id && x.date === today && x.state === 'unmarked').reduce((a, x) => a + x.units, 0);
    let warn = stockAlerts && !isLow(m);
    if (warn && left <= m.lowAt) { alerts.add(addDays(today, 1)); warn = false; }
    for (let i = 1; i <= AHEAD; i++) {
      const date = addDays(today, i);
      if (!isDue(m, date)) continue;
      for (const t of m.schedule.times) slots.add(`${date} ${t}`);
      left = tidy(left - m.dose * m.schedule.times.length);
      if (warn && left <= m.lowAt) { alerts.add(addDays(date, 1)); warn = false; }
    }
  }
  return [
    ...[...slots].map((s): Item => ({ at: local(s.slice(0, 10), s.slice(11)), kind: 'dose', label: s.slice(11) })),
    ...[...alerts].map((x): Item => ({ at: local(x, '10:00'), kind: 'stock' })),
  ].filter((i) => i.at > now).sort((a, b) => a.at - b.at);
}
