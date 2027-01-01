// What a family member sees, and when they're told to buy something. Pure rules, tested in tests/share.test.ts.
// Only what's listed in `Share` ever leaves the phone, and it's locked before it does.
import { type Data, type DoseState, addDays, dosesOn, isLow, isPaused, needFor, refillBy, supplyOf } from './logic';

export interface Share {
  v: 1;
  name: string;
  date: string; // the day the doses are for
  at: number;
  meds: { id: string; name: string; unit: string; stock: number; low: boolean; buyBy: string | null; need?: number; days?: number; paused?: { until?: string } }[];
  doses: { time: string; name: string; units: number; unit: string; state: DoseState }[];
}
export interface Bought { id: string; medId: string; name: string; unit: string; n: number; at: number }

const visible = (d: Data) => d.meds.filter((m) => !m.removed && !m.hidden);

export function shareOf(d: Data, today: string, at: number): Share {
  const meds = visible(d), ids = new Set(meds.map((m) => m.id));
  return {
    v: 1, name: d.settings[0]!.name, date: today, at,
    meds: meds.map((m) => { const by = refillBy(d, m, today); return { id: m.id, name: m.name, unit: m.unit, stock: m.stock, low: isLow(d, m, today), buyBy: by, ...(by ? { need: needFor(m, by), days: supplyOf(m) } : {}), ...(isPaused(m, today) ? { paused: m.pause!.until ? { until: m.pause!.until } : {} } : {}) }; }),
    // Only scheduled doses. Extra and as-needed ones stay private.
    doses: dosesOn(d, today).filter((x) => !x.extra && ids.has(x.medId)).map((x) => ({ time: x.time, name: x.name, units: x.units, unit: x.unit, state: x.state })),
  };
}

const nine = (date: string) => new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8), 9).getTime();

/**
 * One alert per medicine, at 09:00 a week before it's needed, or the next 09:00 if it's already closer than that.
 * `planned` remembers what was scheduled, so nobody is told twice until it has been restocked.
 */
export function buyAlerts(d: Data, today: string, now: number, planned: Record<string, number>): { at: number[]; planned: Record<string, number> } {
  const next: Record<string, number> = {}, soon = nine(today) > now ? nine(today) : nine(addDays(today, 1));
  for (const m of visible(d)) {
    const by = refillBy(d, m, today);
    if (!by) continue;
    const due = nine(addDays(by, -7)), was = planned[m.id];
    next[m.id] = due > now ? due : was !== undefined ? (was <= now ? was : Math.min(was, soon)) : soon;
  }
  return { at: [...new Set(Object.values(next).filter((t) => t > now))].sort((a, b) => a - b), planned: next };
}

export function isShare(x: any): x is Share {
  return x?.v === 1 && typeof x.name === 'string' && typeof x.date === 'string' && typeof x.at === 'number'
    && Array.isArray(x.meds) && x.meds.every((m: any) => typeof m?.id === 'string' && typeof m.name === 'string' && typeof m.unit === 'string' && Number.isFinite(m.stock) && (m.need === undefined || Number.isFinite(m.need)) && (m.days === undefined || Number.isFinite(m.days)) && (m.paused === undefined || (!!m.paused && (m.paused.until === undefined || /^\d{4}-\d\d-\d\d$/.test(m.paused.until)))))
    && Array.isArray(x.doses) && x.doses.every((o: any) => typeof o?.time === 'string' && typeof o.name === 'string');
}
export const isBought = (x: any): x is Bought => typeof x?.medId === 'string' && typeof x.name === 'string' && typeof x.unit === 'string' && Number.isFinite(x.n) && x.n > 0 && x.n <= 1e5;
