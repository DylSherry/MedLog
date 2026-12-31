// Works out when to remind her. The result holds times only: no names, doses or anything else about her.
import { type Data, addDays, isDue, lowDaysOf, refillBy } from './logic';

export type Item = { at: number; kind: 'dose'; label: string } | { at: number; kind: 'stock' };
const AHEAD = 60; // days; refreshed every time the app opens

const local = (date: string, time: string) => new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8), +time.slice(0, 2), +time.slice(3)).getTime();

export function reminders(d: Data, today: string, now: number, stockAlerts: boolean): Item[] {
  const slots = new Set<string>(), alerts = new Set<string>(), meds = d.meds.filter((m) => !m.removed);
  for (const x of d.doses) if (x.date === today && x.state === 'unmarked' && !x.extra) slots.add(`${today} ${x.time}`);
  for (const m of meds) {
    // One alert, on the day it starts running low. If that has passed, the app already shows it.
    const by = stockAlerts ? refillBy(d, m, today) : null, day = by && addDays(by, -lowDaysOf(m));
    if (day && day >= today && day <= addDays(today, AHEAD)) alerts.add(day);
    for (let i = 1; i <= AHEAD; i++) {
      const date = addDays(today, i);
      if (!isDue(m, date)) continue;
      for (const t of m.schedule.times) slots.add(`${date} ${t}`);
    }
  }
  return [
    ...[...slots].map((s): Item => ({ at: local(s.slice(0, 10), s.slice(11)), kind: 'dose', label: s.slice(11) })),
    ...[...alerts].map((x): Item => ({ at: local(x, '10:00'), kind: 'stock' })),
  ].filter((i) => i.at > now).sort((a, b) => a.at - b.at);
}
