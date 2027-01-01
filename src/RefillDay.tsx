import { bySoonest, daysBetween, refillDays, weekday } from './logic';
import { commit, getData, useData } from './store';
import { DAY, Icon, Seg, count, shortDate } from './ui';

export interface Need { id: string; name: string; unit: string; stock: number; by: string | null; need?: number; days?: number; paused?: { until?: string } }

export const dateText = (date: string, today: string) => `${shortDate(date)}${date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${date.slice(0, 4)}`}`;

/** What to say while she's on a break, or nothing once it's over. */
export const pausedText = (p: { until?: string } | undefined, today: string) => (!p || (p.until && p.until <= today) ? '' : p.until ? `Paused until ${dateText(p.until, today)}` : 'Paused');

/** The next day to go shopping, and everything worth buying on it. */
export function RefillDay({ items, today }: { items: Need[]; today: string }) {
  const [next, after] = refillDays(items, today);
  if (!next) return null;
  const away = daysBetween(today, next.day);
  return (
    <section className="card pad refill" aria-label="Next refill day">
      <div className="row"><span className="badge due"><Icon n="bag" /></span>
        <span className="grow"><span className="sub">Next refill day</span><h2>{away === 0 ? 'Today' : `${DAY[weekday(next.day)]} ${dateText(next.day, today)}`}</h2></span>
        {away > 0 && <span className="tag due">{away === 1 ? 'Tomorrow' : `In ${away} days`}</span>}</div>
      <ul>{next.items.map((m) => <li key={m.id}><span className="grow"><b>{m.name}</b><small>{m.by! <= today ? 'Needed now' : pausedText(m.paused, today) || `Lasts until ${shortDate(m.by!)}`}</small></span>{!!m.need && <span className="need">Buy {count(m.need, m.unit)}<small>for {m.days ?? 30} days</small></span>}</li>)}</ul>
      {after && <small>After that: {dateText(after.day, today)}, {count(after.items.length, 'medicine')}</small>}
    </section>
  );
}

/** The chosen order, remembered on this phone. */
export function useOrder() {
  const name = useData().settings[0]!.sort === 'name';
  return {
    sort: <T extends { name: string; by: string | null }>(x: T[]) => [...x].sort(name ? (a, b) => a.name.localeCompare(b.name) : bySoonest),
    control: <Seg label="Order" value={name ? 'name' : 'soonest'} options={[['soonest', 'Needed soonest'], ['name', 'A to Z']]} onChange={(sort) => { commit({ settings: [{ ...getData().settings[0]!, sort }] }).catch(() => {}); }} />,
  };
}
