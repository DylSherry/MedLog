// Turns a stretch of her records into a PDF for a doctor. Only counts and averages what she logged: no advice, no conclusions.
import { type Data, type Med, checkInCount, daysBetween, fromMl, oneOffTotals, range, tidy, topic } from './logic';
import { PAGE, Pdf, wrap } from './pdf';
import { count, longDate, shortDate } from './words';

export interface Parts { meds: boolean; doses: boolean; mood: boolean; water: boolean; notes: boolean }
const L = 48, W = PAGE.w - 2 * L, INK = [0.24, 0.2, 0.44] as [number, number, number], GREY = [0.42, 0.4, 0.5] as [number, number, number], PALE = [0.93, 0.91, 0.97] as [number, number, number];
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '-');
const full = (x: string) => `${shortDate(x)} ${x.slice(0, 4)}`;

export function summaryPdf(d: Data, start: string, to: string, today: string, parts: Parts, schedule: (m: Med) => string): { bytes: Uint8Array<ArrayBuffer>; pages: number } {
  // Days before she started using the app would only look like gaps.
  const s = d.settings[0]!, from = start < s.started && s.started <= to ? s.started : start, days = range(from, to), inside = (x: { date: string }) => x.date >= from && x.date <= to, p = new Pdf();
  let y = 0;
  const room = (h: number) => { if (y + h > PAGE.h - 58) { p.page(); y = 54; } };
  const head = (t: string, sub = '') => { room(64); y += 26; p.text(t, L, y, 13, { bold: true, colour: INK }); if (sub) p.text(sub, L + W, y, 9, { right: true, colour: GREY }); y += 7; p.box(L, y, W, 1, PALE); y += 6; };
  /** A row of columns: widths are shares of the page, and long text wraps. */
  const row = (cells: string[], share: number[], o: { bold?: boolean; colour?: [number, number, number]; size?: number } = {}) => {
    const size = o.size ?? 10, lines = cells.map((c, i) => wrap(c, W * share[i]! - 10, size, o.bold)), h = Math.max(...lines.map((l) => l.length)) * (size + 3.5) + 5;
    room(h);
    let x = L;
    lines.forEach((l, i) => { l.forEach((t, k) => p.text(t, x, y + size + k * (size + 3.5), size, o)); x += W * share[i]!; });
    y += h;
  };
  const titles = (c: string[], share: number[]) => row(c, share, { size: 8.5, colour: GREY });
  const none = (t: string) => row([t], [1], { colour: GREY });

  y = 58;
  p.text(s.name ? `Health summary for ${s.name}` : 'Health summary', L, y, 20, { bold: true, colour: INK }); y += 18;
  p.text(`${full(from)} to ${full(to)} (${count(days.length, 'day')})`, L, y, 11); p.text(`Made on ${full(today)}`, L + W, y, 9, { right: true, colour: GREY }); y += 6;

  if (parts.meds) {
    head('Current medicines');
    const meds = d.meds.filter((m) => !m.removed).sort((a, b) => a.name.localeCompare(b.name)), c = [0.34, 0.16, 0.5];
    if (meds.length) { titles(['Name', 'Dose', 'When'], c); for (const m of meds) row([m.name + (m.note ? `\n${m.note}` : ''), count(m.dose, m.unit), schedule(m)], c); } else none('None listed.');
  }
  if (parts.doses) {
    const all = d.doses.filter(inside), due = all.filter((x) => !x.extra && (x.date < today || x.state !== 'unmarked')), n = (l: typeof all, k: string) => l.filter((x) => x.state === k).length;
    head('Doses', due.length ? `${pct(n(due, 'taken'), due.length)} taken overall` : '');
    const c = [0.34, 0.22, 0.14, 0.15, 0.15];
    if (due.length) {
      titles(['Medicine', 'Taken', 'Missed', 'Not marked', 'Extra'], c);
      const by = new Map<string, typeof all>();
      for (const x of all) if (!x.asNeeded) by.set(x.medId, [...(by.get(x.medId) ?? []), x]);
      for (const l of [...by.values()].sort((a, b) => a.at(-1)!.name.localeCompare(b.at(-1)!.name))) {
        const q = l.filter((x) => due.includes(x)), extra = l.filter((x) => x.extra).length;
        if (q.length || extra) row([l.at(-1)!.name, q.length ? `${n(q, 'taken')} of ${q.length} (${pct(n(q, 'taken'), q.length)})` : '-', String(n(q, 'missed')), String(n(q, 'unmarked')), extra ? String(extra) : '-'], c);
      }
    } else none('No doses in this time.');
    const need = oneOffTotals(all), e = [0.34, 0.22, 0.22, 0.22];
    if (need.length) { head('Taken as needed'); titles(['Name', 'Times', 'On', 'Last'], e); for (const x of need) row([x.name, String(x.times), count(x.days, 'day'), full(x.last.date)], e); }
  }
  if (parts.mood) {
    const checks = d.checkins.filter(inside), used = d.prompts.filter((q) => checks.some((c) => c.answers[q.id]?.length)).sort((a, b) => a.order - b.order);
    const done = days.filter((x) => { const c = checkInCount(d, x); return c.of > 0 && c.done >= c.of; }).length;
    head('Symptoms and mood', `Full check-in on ${done} of ${count(days.length, 'day')}`);
    if (!used.length) none('No check-ins in this time.');
    for (const q of used) {
      const answered = checks.filter((c) => c.answers[q.id]?.length), rows = q.options.map((o) => {
        const l = answered.filter((c) => c.answers[q.id]!.includes(o.id)), v = l.map((c) => c.levels?.[q.id]?.[o.id]).filter((n): n is number => n !== undefined);
        return { o, n: l.length, avg: v.length ? tidy(Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10) : null, top: v.length ? Math.max(...v) : null, rated: v.length };
      }).filter((r) => r.n);
      room(60); y += 6; row([`${topic(q.text)} (answered on ${count(answered.length, 'day')})`], [1], { bold: true });
      if (q.type === 'multi') {
        const c = [0.34, 0.22, 0.24, 0.2], list = [...rows].sort((a, b) => Number(!!a.o.none) - Number(!!b.o.none) || b.n - a.n);
        titles(['', 'Days', 'Average strength', 'Strongest'], c);
        for (const r of list) row([r.o.none ? `${r.o.label} (no symptoms)` : r.o.label, `${r.n} (${pct(r.n, answered.length)})`, r.avg === null ? '-' : `${r.avg} of 5${r.rated < r.n ? ` (${count(r.rated, 'day')})` : ''}`, r.top === null ? '-' : `${r.top} of 5`], c);
      } else row([rows.map((r) => `${r.o.label}: ${count(r.n, 'day')}`).join(', ')], [1]);
    }
    if (used.some((q) => q.type === 'multi')) row(['Strength is the patient’s own rating: 1 is mild, 5 is severe.'], [1], { size: 8.5, colour: GREY });
  }
  if (parts.water) {
    const w = d.water.filter((x) => inside(x) && x.ml > 0), total = w.reduce((a, b) => a + b.ml, 0), u = s.waterUnit;
    head('Water');
    if (w.length) row([`Average ${fromMl(total / w.length, u)} ${u} a day, over ${count(w.length, 'day')} logged.${s.goal ? ` Goal of ${fromMl(s.goal, u)} ${u} reached on ${count(w.filter((x) => x.ml >= s.goal!).length, 'day')}.` : ''}`], [1]); else none('None logged in this time.');
  }
  if (parts.notes) {
    const l = d.entries.filter((e) => inside(e) && e.text.trim()).sort((a, b) => a.date.localeCompare(b.date));
    head('Logbook');
    if (!l.length) none('No entries in this time.');
    for (const e of l) { room(40); row([longDate(e.date)], [1], { bold: true }); for (const t of wrap(e.text.trim(), W - 10, 10)) row([t], [1]); y += 6; }
  }
  for (let i = 0; i < p.count; i++) {
    p.text('Recorded by the patient in MedLog. Not a medical record.', L, PAGE.h - 34, 8.5, { colour: GREY, page: i });
    p.text(`Page ${i + 1} of ${p.count}`, L + W, PAGE.h - 34, 8.5, { colour: GREY, right: true, page: i });
  }
  return { bytes: p.bytes(`Health summary, ${full(from)} to ${full(to)}`), pages: p.count };
}
export const longest = (from: string, to: string) => daysBetween(from, to) <= 366;
