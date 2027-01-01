// Pure rules for doses, stock, schedules, refills and check-ins.
// No storage or network calls here, so all of it can be tested with fixed inputs.

import type { Theme } from './theme';

export type Schedule =
  | { type: 'daily'; times: string[] }
  | { type: 'weekdays'; times: string[]; days: number[] } // 0 = Sunday
  | { type: 'interval'; times: string[]; every: number }
  | { type: 'cycle'; times: string[]; on: number; off: number }; // e.g. 2 days on, 1 day off

/** A break from a medicine. `from` is the first day off and `until` the first day back. Without `until` it lasts until she resumes. */
export interface Pause { from: string; until?: string }

export interface Med {
  id: string;
  name: string;
  dose: number; // units per dose
  unit: string;
  stock: number; // same unit as the dose
  lowAt: number; // the old warning level, in units. Still read when lowDays isn't set
  lowDays?: number; // warn when this many days are left
  lastFill?: number; // how much was added last time, offered again
  supply?: number; // days one refill should last. 30 when not set
  note?: string; // hers only: never shared with family
  schedule: Schedule;
  start: string; // first day, and the anchor for "every X days" and "on and off"
  through: string; // last day whose doses have been created
  removed?: boolean; // hidden, but its history stays
  hidden?: boolean; // left out of the family view
  pause?: Pause; // now or coming up. Cleared once she's back on it
}

export type DoseState = 'unmarked' | 'taken' | 'missed';

export interface Dose {
  id: string; // medId|date|time, so the same dose can never exist twice
  medId: string;
  date: string;
  time: string;
  name: string;
  units: number;
  unit: string;
  state: DoseState;
  used: number; // units taken from stock, given back if the mark is undone
  extra?: boolean; // taken outside the schedule
  asNeeded?: boolean; // something she isn't on a schedule for; always `extra` too, and never has stock
}

export interface Option { id: string; label: string; none?: boolean; hidden?: boolean }
export interface Prompt {
  id: string;
  text: string;
  type: 'single' | 'multi';
  faces?: boolean;
  options: Option[];
  order: number;
  from: string; // asked on days from here...
  until?: string; // ...up to, but not including, here
  rate?: boolean; // each answer can also have a strength from 1 to 5
}
export interface CheckIn { date: string; answers: Record<string, string[]>; levels?: Record<string, Record<string, number>> }
export interface Water { date: string; ml: number }
export interface Entry { date: string; text: string }
/** Something she takes now and then, remembered so she can log it with one tap. */
export interface OneOff { id: string; name: string; dose: number; unit: string }
export type WaterUnit = 'ml' | 'L' | 'fl oz';
export interface Bottle { id: string; ml: number; name: string }
export interface Settings {
  id: 'main';
  name: string;
  started: string;
  waterUnit: WaterUnit;
  goal: number | null; // ml
  bottles: Bottle[];
  mainBottle: string;
  lastExport?: string;
  theme?: Theme;
  oneOffs?: OneOff[];
  sort?: 'soonest' | 'name'; // how medicines are listed. Soonest when not set
  look?: 'light' | 'dark'; // follows the phone when not set
  text?: 'normal' | 'large' | 'larger'; // follows the phone when not set
}

export interface Data {
  meds: Med[];
  doses: Dose[];
  prompts: Prompt[];
  checkins: CheckIn[];
  water: Water[];
  entries: Entry[];
  settings: Settings[];
}
export type Table = keyof Data;
export const TABLES: Table[] = ['meds', 'doses', 'prompts', 'checkins', 'water', 'entries', 'settings'];
export const keyOf = (t: Table) => (t === 'checkins' || t === 'water' || t === 'entries' ? 'date' : 'id');

/* ---------- dates: plain local 'YYYY-MM-DD' and 'HH:MM', never timestamps ---------- */

const two = (n: number) => String(n).padStart(2, '0');
export const dateOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const timeOf = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;
const utc = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export const addDays = (s: string, n: number) => new Date(utc(s) + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 864e5);
export const weekday = (s: string) => new Date(utc(s)).getUTCDay();
export const weekStart = (s: string) => addDays(s, -weekday(s));
export const range = (a: string, b: string) => Array.from({ length: Math.max(0, daysBetween(a, b) + 1) }, (_, i) => addDays(a, i));

/** Avoids 0.1 + 0.2 style leftovers with half and quarter tablets. */
export const tidy = (n: number) => Math.round(n * 1000) / 1000;

/* ---------- schedules and doses ---------- */

export const isPaused = (m: Pick<Med, 'pause'>, date: string) => !!m.pause && m.pause.from <= date && (!m.pause.until || date < m.pause.until);
/** "Every X days" and "on and off" count again from the day she's back on it. */
const anchored = (s: Schedule) => s.type === 'interval' || s.type === 'cycle';
const restarted = (m: Med, day: string): Med => { const { pause: _was, ...rest } = m; return anchored(m.schedule) ? { ...rest, start: day } : rest; };

export function isDue(med: Pick<Med, 'schedule' | 'start' | 'pause'>, date: string): boolean {
  if (date < med.start || isPaused(med, date)) return false;
  const s = med.schedule, start = med.pause?.until && date >= med.pause.until ? med.pause.until : med.start;
  if (s.type === 'daily') return true;
  if (s.type === 'weekdays') return s.days.includes(weekday(date));
  if (s.type === 'cycle') return daysBetween(start, date) % (s.on + s.off) < s.on;
  return daysBetween(start, date) % s.every === 0;
}

const makeDose = (m: Med, date: string, time: string): Dose => ({
  id: `${m.id}|${date}|${time}`, medId: m.id, date, time, name: m.name, units: m.dose, unit: m.unit, state: 'unmarked', used: 0,
});

/** Creates the doses for every day up to today that don't exist yet. Never marks anything. */
export function createDueDoses(d: Data, today: string): { meds: Med[]; doses: Dose[] } {
  const have = new Set(d.doses.map((x) => x.id));
  const meds: Med[] = [], doses: Dose[] = [];
  for (const m of d.meds) {
    if (m.removed || m.through >= today) continue;
    for (const date of range(addDays(m.through, 1), today)) {
      if (!isDue(m, date)) continue;
      for (const t of m.schedule.times) {
        const x = makeDose(m, date, t);
        if (!have.has(x.id)) doses.push(x);
      }
    }
    const next = { ...m, through: today }, back = m.pause?.until;
    meds.push(back && back <= today ? restarted(next, back) : next);
  }
  return { meds, doses };
}

/**
 * Saves a new or edited medication and rebuilds today's doses to match.
 * Doses already marked are never touched. A dose time that has already passed today isn't added,
 * because the stock she types in is what's left now.
 */
export function saveMed(d: Data, med: Med, today: string, now: string): { meds: Med[]; doses: Dose[]; dropDoses: string[] } {
  const m = { ...med, schedule: { ...med.schedule, times: [...new Set(med.schedule.times)].sort() } as Schedule, through: today };
  const mine = d.doses.filter((x) => x.medId === m.id && x.date === today && !x.extra);
  const marked = mine.filter((x) => x.state !== 'unmarked'), open = mine.filter((x) => x.state === 'unmarked');
  let times = isDue(m, today) ? [...m.schedule.times] : [];
  const unmatched = marked.filter((x) => {
    if (!times.includes(x.time)) return true;
    times = times.filter((t) => t !== x.time);
    return false;
  });
  // A marked dose whose time was edited still counts as that dose, so drop the nearest new time.
  const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);
  for (const x of unmatched) {
    const near = [...times].sort((a, b) => Math.abs(mins(a) - mins(x.time)) - Math.abs(mins(b) - mins(x.time)))[0];
    times = times.filter((t) => t !== near);
  }
  const doses = times.filter((t) => t > now || open.some((x) => x.time === t)).map((t) => makeDose(m, today, t));
  const keep = new Set(doses.map((x) => x.id));
  return { meds: [m], doses, dropDoses: open.filter((x) => !keep.has(x.id)).map((x) => x.id) };
}

/**
 * Starts, changes or ends a break. Ending one is `null`, and she's back on it from today.
 * Today's doses follow: unmarked ones go when it starts today, and ones still to come return when it ends.
 */
export function setPause(d: Data, id: string, pause: Pause | null, today: string, now: string): { meds: Med[]; doses: Dose[]; dropDoses: string[] } {
  const m = d.meds.find((x) => x.id === id);
  if (!m) return { meds: [], doses: [], dropDoses: [] };
  const { pause: was, ...rest } = m;
  return saveMed(d, pause ? { ...rest, pause } : was && was.from < today ? restarted(m, today) : rest, today, now);
}

/** Whether stock will be low on the day she's back on it. */
export function lowAtRestart(d: Data, m: Med, today: string): boolean {
  const by = refillBy(d, m, today), back = m.pause?.until;
  return m.stock < m.dose || (!!back && by !== null && daysBetween(back, by) <= lowDaysOf(m));
}

/** Medicines that are paused now and start again within a week. */
export const restartingSoon = (d: Data, today: string) => d.meds
  .filter((m) => !m.removed && isPaused(m, today) && !!m.pause!.until && daysBetween(today, m.pause!.until) <= 7)
  .sort((a, b) => a.pause!.until!.localeCompare(b.pause!.until!) || a.name.localeCompare(b.name));

/** Hides a medication. Marked doses stay in the history; unmarked ones go. */
export function removeMed(d: Data, id: string) {
  const m = d.meds.find((x) => x.id === id);
  return {
    meds: m ? [{ ...m, removed: true }] : [],
    dropDoses: d.doses.filter((x) => x.medId === id && x.state === 'unmarked').map((x) => x.id),
  };
}

/**
 * The only way a dose changes state. Dose and stock change together.
 * Setting the state it already has does nothing, so a double tap can't subtract twice.
 */
export function markDose(d: Data, id: string, state: DoseState): { meds: Med[]; doses: Dose[] } {
  const x = d.doses.find((y) => y.id === id);
  if (!x || x.state === state) return { meds: [], doses: [] };
  const m = d.meds.find((y) => y.id === x.medId);
  const stock = tidy((m?.stock ?? 0) + x.used); // give back what an earlier mark used
  const used = state === 'taken' && m ? Math.min(stock, x.units) : 0;
  return {
    doses: [{ ...x, state, used }],
    meds: m && used !== x.used ? [{ ...m, stock: tidy(stock - used) }] : [],
  };
}

/** Marks several doses as one change, such as everything due at 08:00. */
export function markDoses(d: Data, marks: { id: string; state: DoseState }[]): { meds: Med[]; doses: Dose[] } {
  const meds = new Map<string, Med>(), doses = new Map<string, Dose>();
  let now = d;
  for (const { id, state } of marks) {
    const c = markDose(now, id, state);
    c.meds.forEach((m) => meds.set(m.id, m));
    c.doses.forEach((x) => doses.set(x.id, x));
    now = { ...now, meds: now.meds.map((m) => meds.get(m.id) ?? m), doses: now.doses.map((x) => doses.get(x.id) ?? x) };
  }
  return { meds: [...meds.values()], doses: [...doses.values()] };
}

/** Logs a dose taken outside the schedule and lowers stock. Scheduled doses aren't affected. */
export function addExtra(d: Data, medId: string, units: number, date: string, time: string, key: string): { meds: Med[]; doses: Dose[] } {
  const m = d.meds.find((x) => x.id === medId), id = `${medId}|${date}|${time}|extra-${key}`;
  if (!m || d.doses.some((x) => x.id === id)) return { meds: [], doses: [] };
  const used = Math.min(m.stock, units);
  return { meds: [{ ...m, stock: tidy(m.stock - used) }], doses: [{ ...makeDose(m, date, time), id, units, state: 'taken', used, extra: true }] };
}

/** Deletes an extra dose and gives its stock back. */
export function removeExtra(d: Data, id: string): { meds: Med[]; dropDoses: string[] } {
  const x = d.doses.find((y) => y.id === id && y.extra), m = x && d.meds.find((y) => y.id === x.medId);
  return { meds: m ? [{ ...m, stock: tidy(m.stock + x!.used) }] : [], dropDoses: x ? [id] : [] };
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Logs something taken as needed, and remembers its name, amount and unit. No stock, schedule or reminders. */
export function addOneOff(d: Data, name: string, units: number, unit: string, date: string, time: string, key: string): { doses: Dose[]; settings: Settings[] } {
  const s = d.settings[0]!, list = s.oneOffs ?? [], old = list.find((o) => sameName(o.name, name));
  const o: OneOff = { id: old?.id ?? `need-${key}`, name: old?.name ?? name.trim(), dose: units, unit: unit.trim() };
  return {
    doses: [{ id: `${o.id}|${date}|${time}|extra-${key}`, medId: o.id, date, time, name: o.name, units, unit: o.unit, state: 'taken', used: 0, extra: true, asNeeded: true }],
    settings: [{ ...s, oneOffs: old ? list.map((x) => (x === old ? o : x)) : [...list, o] }],
  };
}
/** Takes a name off the quick list. Everything already logged stays. */
export const forgetOneOff = (d: Data, id: string): { settings: Settings[] } => ({ settings: [{ ...d.settings[0]!, oneOffs: (d.settings[0]!.oneOffs ?? []).filter((o) => o.id !== id) }] });

export const lastTaken = (d: Data, name: string): Dose | undefined =>
  d.doses.filter((x) => x.asNeeded && sameName(x.name, name)).sort(byTime).at(-1);

/** As-needed doses grouped by name, most often first. */
export function oneOffTotals(doses: Dose[]): { name: string; times: number; days: number; last: Dose }[] {
  const by = new Map<string, Dose[]>();
  for (const x of doses) if (x.asNeeded) by.set(x.name.trim().toLowerCase(), [...(by.get(x.name.trim().toLowerCase()) ?? []), x]);
  return [...by.values()].map((a) => { const last = [...a].sort(byTime).at(-1)!; return { name: last.name, times: a.length, days: new Set(a.map((x) => x.date)).size, last }; })
    .sort((a, b) => b.times - a.times || a.name.localeCompare(b.name));
}

export const byTime = (a: Dose, b: Dose) => (a.date + a.time + a.name).localeCompare(b.date + b.time + b.name);
export const dosesOn = (d: Data, date: string) => d.doses.filter((x) => x.date === date).sort(byTime);

/* ---------- refills ---------- */

const HORIZON = 730;

/**
 * The day to have a refill by: the day before the first dose that stock can't cover.
 * Counts down over the real schedule, starting with today's doses that aren't marked yet.
 * Null means there's enough for two years.
 */
export function refillBy(d: Data, m: Med, today: string): string | null {
  let left = m.stock;
  for (const x of dosesOn(d, today)) {
    if (x.medId !== m.id || x.state !== 'unmarked') continue;
    left = tidy(left - x.units);
    if (left < 0) return today;
  }
  for (let i = 1; i <= HORIZON; i++) {
    const date = addDays(today, i);
    if (!isDue(m, date)) continue;
    left = tidy(left - m.dose * m.schedule.times.length);
    if (left < 0) return addDays(date, -1);
  }
  return null;
}

/** Needed soonest first. Things with plenty left (null) go last. */
export const bySoonest = (a: { name: string; by: string | null }, b: { name: string; by: string | null }) => (a.by ?? '9999').localeCompare(b.by ?? '9999') || a.name.localeCompare(b.name);

const TOGETHER = 5, EARLY = 3;
/**
 * Groups medicines into shopping days. Each group is the first one to run out plus everything that runs out
 * within 5 days of it. The day is 3 days before that first one, or today if that has passed.
 */
export function refillDays<T extends { name: string; by: string | null }>(items: T[], today: string): { day: string; items: T[] }[] {
  const out: { day: string; end: string; items: T[] }[] = [];
  for (const x of items.filter((x) => x.by !== null).sort(bySoonest)) {
    const by = x.by! < today ? today : x.by!, last = out.at(-1);
    if (last && by <= last.end) { last.items.push(x); continue; }
    const day = addDays(by, -EARLY);
    out.push({ day: day < today ? today : day, end: addDays(by, TOGETHER), items: [x] });
  }
  return out.map(({ day, items }) => ({ day, items }));
}

/** How many units a normal day uses, averaged over the schedule. */
const perDay = (m: Med) => {
  const s = m.schedule, days = s.type === 'daily' ? 1 : s.type === 'weekdays' ? s.days.length / 7 : s.type === 'cycle' ? s.on / (s.on + s.off) : 1 / s.every;
  return m.dose * s.times.length * days;
};
/** Days of warning. A level she once chose in tablets becomes the days it would last, and never less than a week. */
export const lowDaysOf = (m: Med) => m.lowDays ?? (m.lowAt === 7 ? 7 : Math.max(7, Math.min(60, Math.ceil(m.lowAt / perDay(m)))));
/** Running low goes by how long it will last, so something taken often warns in time. */
export function isLow(d: Data, m: Med, today: string): boolean {
  const by = refillBy(d, m, today);
  return (m.stock < m.dose && !m.pause) || (by !== null && daysBetween(today, by) <= lowDaysOf(m));
}
export const supplyOf = (m: Med) => m.supply ?? 30;
/** What one refill period uses, from the day after it runs out. Whole units, so nobody buys half a tablet. */
export function needFor(med: Med, by: string): number {
  // A refill is the same size whether or not a break is coming. What's left over is there for afterwards.
  const { pause, ...rest } = med, m: Med = pause?.until && by >= addDays(pause.until, -1) ? restarted(med, pause.until) : rest;
  return Math.ceil(tidy(range(addDays(by, 1), addDays(by, supplyOf(m))).filter((x) => isDue(m, x)).length * m.dose * m.schedule.times.length));
}

/* ---------- check-ins ---------- */

export const promptsOn = (d: Data, date: string) =>
  d.prompts.filter((p) => p.from <= date && (!p.until || date < p.until)).sort((a, b) => a.order - b.order);

export function checkInCount(d: Data, date: string) {
  const asked = promptsOn(d, date), a = d.checkins.find((c) => c.date === date)?.answers ?? {};
  return { done: asked.filter((p) => a[p.id]?.length).length, of: asked.length };
}

/** Picking a single-choice answer again clears it. "None" clears the other symptoms, and they clear it. */
export function answer(d: Data, date: string, p: Prompt, optionId: string): CheckIn {
  const entry = d.checkins.find((c) => c.date === date), old = entry?.answers ?? {};
  const cur = old[p.id] ?? [], on = cur.includes(optionId), opt = p.options.find((o) => o.id === optionId);
  let next: string[];
  if (on) next = cur.filter((x) => x !== optionId);
  else if (p.type === 'single' || opt?.none) next = [optionId];
  else next = [...cur.filter((x) => !p.options.find((o) => o.id === x)?.none), optionId];
  return withLevels({ date, answers: { ...old, [p.id]: next } }, entry?.levels);
}

/** Keeps strengths only for answers that are still picked. */
function withLevels(c: CheckIn, levels: CheckIn['levels']): CheckIn {
  const kept = Object.entries(levels ?? {})
    .map(([p, l]) => [p, Object.fromEntries(Object.entries(l).filter(([o]) => c.answers[p]?.includes(o)))] as const)
    .filter(([, l]) => Object.keys(l).length);
  return kept.length ? { ...c, levels: Object.fromEntries(kept) } : c;
}

/** Whether answers to this question can be rated from 1 (mild) to 5 (severe). On for symptoms unless she turns it off. */
export const rates = (p: Prompt) => p.type === 'multi' && (p.rate ?? p.id === 'symptoms');

/** Rates an answer she has picked. 0 clears the rating. */
export function rate(d: Data, date: string, promptId: string, optionId: string, level: number): CheckIn | null {
  const c = d.checkins.find((x) => x.date === date);
  if (!c?.answers[promptId]?.includes(optionId)) return null;
  const { [optionId]: _was, ...rest } = c.levels?.[promptId] ?? {};
  return withLevels({ date, answers: c.answers }, { ...c.levels, [promptId]: level ? { ...rest, [optionId]: level } : rest });
}

/** A question as a heading over several days: "Energy level today?" becomes "Energy level". */
export const topic = (text: string) => (/^how did you feel today\?$/i.test(text) ? 'How you felt' : /^any symptoms today\?$/i.test(text) ? 'Symptoms' : text.replace(/\s+today\s*\?$/i, ''));

/* ---------- water ---------- */

const OZ = 29.5735;
export const fromMl = (ml: number, u: WaterUnit) => (u === 'ml' ? Math.round(ml) : u === 'L' ? Math.round(ml / 10) / 100 : Math.round((ml / OZ) * 10) / 10);
export const toMl = (n: number, u: WaterUnit) => (u === 'ml' ? n : u === 'L' ? Math.round(n * 1000) : tidy(n * OZ));
/** Bottles read best in ml below a litre and in L above it. */
export const showMl = (ml: number, u: WaterUnit) =>
  u === 'fl oz' ? `${fromMl(ml, u)} fl oz` : ml >= 1000 ? `${fromMl(ml, 'L')} L` : `${Math.round(ml)} ml`;
export const waterOn = (d: Data, date: string) => d.water.find((w) => w.date === date)?.ml ?? 0;

/* ---------- starting data ---------- */

const opts = (...labels: string[]): Option[] =>
  labels.map((label) => ({ id: label.toLowerCase().replace(/[^a-z]+/g, '-'), label, ...(label === 'None' ? { none: true } : {}) }));

export const firstData = (today: string): Data => ({
  meds: [], doses: [], checkins: [], water: [], entries: [],
  prompts: [
    { id: 'feel', text: 'How did you feel today?', type: 'single', faces: true, order: 0, from: '2000-01-01', options: opts('Great', 'Good', 'OK', 'Low', 'Rough') },
    { id: 'energy', text: 'Energy level today?', type: 'single', order: 1, from: '2000-01-01', options: opts('Very low', 'Low', 'Moderate', 'High') },
    { id: 'symptoms', text: 'Any symptoms today?', type: 'multi', order: 2, from: '2000-01-01', options: opts('None', 'Dizziness', 'Rapid heartbeat', 'Fatigue', 'Brain fog', 'Headache', 'Nausea') },
  ],
  settings: [{
    id: 'main', name: '', started: today, waterUnit: 'L', goal: null, mainBottle: 'b1200',
    bottles: [{ id: 'b500', ml: 500, name: '' }, { id: 'b1000', ml: 1000, name: '' }, { id: 'b1200', ml: 1200, name: '' }],
  }],
});

/* ---------- backup files ---------- */

// 2: extra doses and on-and-off schedules. Files from 1 still open.
export const SCHEMA = 2;
export interface Backup { app: 'medlog'; schema: number; exported: string; data: Data }
export const makeBackup = (d: Data, today: string): Backup => ({ app: 'medlog', schema: SCHEMA, exported: today, data: d });

const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(utc(s)) && addDays(s, 0) === s;
const isTime = (s: unknown) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const isNum = (n: unknown): n is number => typeof n === 'number' && isFinite(n) && n >= 0;
const isStr = (s: unknown): s is string => typeof s === 'string';
type Raw = Record<string, any>;
const checks: Record<Table, (r: Raw) => boolean> = {
  meds: (m) => isStr(m.id) && isStr(m.name) && isNum(m.dose) && m.dose > 0 && isStr(m.unit) && isNum(m.stock) && isNum(m.lowAt) && (m.lowDays === undefined || isNum(m.lowDays)) && (m.lastFill === undefined || isNum(m.lastFill)) && (m.supply === undefined || (Number.isInteger(m.supply) && m.supply >= 1 && m.supply <= 365)) && (m.note === undefined || isStr(m.note)) && (m.pause === undefined || (!!m.pause && isDate(m.pause.from) && (m.pause.until === undefined || (isDate(m.pause.until) && m.pause.until > m.pause.from)))) && isDate(m.start) && isDate(m.through)
    && Array.isArray(m.schedule?.times) && m.schedule.times.length > 0 && m.schedule.times.every(isTime)
    && (m.schedule.type === 'daily'
      || (m.schedule.type === 'weekdays' && Array.isArray(m.schedule.days) && m.schedule.days.length > 0 && m.schedule.days.every((x: unknown) => Number.isInteger(x) && (x as number) >= 0 && (x as number) < 7))
      || (m.schedule.type === 'cycle' && [m.schedule.on, m.schedule.off].every((n: unknown) => Number.isInteger(n) && (n as number) > 0))
      || (m.schedule.type === 'interval' && Number.isInteger(m.schedule.every) && m.schedule.every > 0)),
  doses: (x) => isStr(x.id) && isStr(x.medId) && isDate(x.date) && isTime(x.time) && isStr(x.name) && isNum(x.units) && isStr(x.unit) && isNum(x.used) && ['unmarked', 'taken', 'missed'].includes(x.state) && (x.extra === undefined || typeof x.extra === 'boolean') && (x.asNeeded === undefined || (x.asNeeded === true && x.extra === true)),
  prompts: (p) => isStr(p.id) && isStr(p.text) && ['single', 'multi'].includes(p.type) && isNum(p.order) && isDate(p.from) && (p.until === undefined || isDate(p.until))
    && Array.isArray(p.options) && p.options.every((o: Raw) => isStr(o?.id) && isStr(o?.label)),
  checkins: (c) => isDate(c.date) && !!c.answers && typeof c.answers === 'object' && Object.values(c.answers).every((a) => Array.isArray(a) && a.every(isStr))
    && (c.levels === undefined || (!!c.levels && typeof c.levels === 'object' && Object.values(c.levels as Raw).every((l) => !!l && typeof l === 'object' && Object.values(l as Raw).every((n) => Number.isInteger(n) && n >= 1 && n <= 5)))),
  water: (w) => isDate(w.date) && isNum(w.ml),
  entries: (e) => isDate(e.date) && isStr(e.text),
  settings: (s) => s.id === 'main' && isStr(s.name) && isDate(s.started) && ['ml', 'L', 'fl oz'].includes(s.waterUnit) && (s.goal === null || isNum(s.goal)) && isStr(s.mainBottle)
    && Array.isArray(s.bottles) && s.bottles.every((b: Raw) => isStr(b?.id) && isNum(b?.ml) && isStr(b?.name))
    && (s.oneOffs === undefined || (Array.isArray(s.oneOffs) && s.oneOffs.every((o: Raw) => isStr(o?.id) && isStr(o?.name) && isNum(o?.dose) && isStr(o?.unit)))),
};

/** Reads a backup file, or throws a message she can act on. Nothing is changed until this passes. */
export function readBackup(text: string): Backup {
  let b: Raw;
  try { b = JSON.parse(text); } catch { throw new Error("This file can't be read. Choose a MedLog backup file."); }
  if (b?.app !== 'medlog' || !b.data) throw new Error("This isn't a MedLog backup file.");
  if (!Number.isInteger(b.schema) || b.schema > SCHEMA) throw new Error('This backup is from a newer version of MedLog. Close the app, open it again to update, then retry.');
  for (const t of TABLES) {
    const rows = b.data[t];
    const seen = new Set<string>();
    if (!Array.isArray(rows) || !rows.every((r) => r && typeof r === 'object' && checks[t](r) && !seen.has(r[keyOf(t)]) && seen.add(r[keyOf(t)])))
      throw new Error('This backup file is damaged, so nothing was changed.');
  }
  if (b.data.settings.length !== 1) throw new Error('This backup file is damaged, so nothing was changed.');
  return b as Backup;
}

/**
 * Adds what the backup has and this phone doesn't. Where both have something for the same item, the phone wins.
 * An unmarked dose takes the backup's mark, without changing the stock count on the phone.
 */
export function mergeData(mine: Data, theirs: Data): Data {
  const add = <T extends object>(t: Table, a: T[], b: T[], fill?: (x: T, y: T) => T): T[] => {
    const k = keyOf(t) as keyof T, map = new Map(b.map((x) => [x[k], x]));
    const kept = a.map((x) => { const y = map.get(x[k]); map.delete(x[k]); return y && fill ? fill(x, y) : x; });
    return [...kept, ...map.values()];
  };
  const gone = new Set(mine.meds.filter((m) => m.removed).map((m) => m.id));
  const newMeds = new Set(theirs.meds.map((m) => m.id).filter((id) => !mine.meds.some((m) => m.id === id)));
  const a = mine.settings[0]!, b = theirs.settings[0]!;
  const oneOffs = [...(a.oneOffs ?? []), ...(b.oneOffs ?? []).filter((o) => !a.oneOffs?.some((x) => x.id === o.id || sameName(x.name, o.name)))];
  return {
    meds: add('meds', mine.meds, theirs.meds),
    doses: add('doses', mine.doses, theirs.doses
      .filter((x) => !(x.state === 'unmarked' && gone.has(x.medId)))
      .map((x) => (newMeds.has(x.medId) ? x : { ...x, used: 0 })),
      (x, y) => (x.state === 'unmarked' && y.state !== 'unmarked' ? { ...x, state: y.state, used: 0 } : x)),
    prompts: add('prompts', mine.prompts, theirs.prompts),
    checkins: add('checkins', mine.checkins, theirs.checkins, (x, y) => {
      const answers = { ...y.answers };
      for (const [k, v] of Object.entries(x.answers)) if (v.length || !answers[k]) answers[k] = v;
      const levels: Record<string, Record<string, number>> = {};
      for (const k of Object.keys(answers)) { const l = answers[k] === x.answers[k] ? x.levels?.[k] : y.levels?.[k]; if (l) levels[k] = l; }
      return withLevels({ date: x.date, answers }, levels);
    }),
    water: add('water', mine.water, theirs.water, (x, y) => (x.ml ? x : y)),
    entries: add('entries', mine.entries, theirs.entries, (x, y) => (x.text.trim() ? x : y)),
    settings: [{ ...a, name: a.name || b.name, goal: a.goal ?? b.goal, started: a.started < b.started ? a.started : b.started, ...(oneOffs.length ? { oneOffs } : {}) }],
  };
}
