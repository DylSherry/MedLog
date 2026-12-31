import { type CSSProperties, type ReactNode, useMemo, useState } from 'react';
import { type Data, type Dose, type Prompt, addDays, checkInCount, daysBetween, fromMl, oneOffTotals, promptsOn, range, showMl, topic, weekday } from './logic';
import { hasFaces } from './Trackers';
import { DAY, Face, Icon, Seg, Sheet, count, doseText, longDate, month, shortDate } from './ui';

type What = 'all' | 'doses' | 'mood' | 'water';
type Bar = { label: string; parts: { v: number; c: string }[] };
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export function Overview({ d, today, first, onSummary }: { d: Data; today: string; first: What; onSummary: () => void }) {
  const [what, setWhat] = useState<What>(first);
  const [view, setView] = useState<'charts' | 'calendar' | 'summary'>('charts');
  const [span, setSpan] = useState<'7' | '30' | '90' | 'custom'>('7');
  const [from, setFrom] = useState(addDays(today, -13));
  const [to, setTo] = useState(today);
  const [day, setDay] = useState<string | null>(null);

  let a = span === 'custom' ? from || today : addDays(today, 1 - +span), b = span === 'custom' ? to || today : today;
  if (a > b) [a, b] = [b, a];
  if (b > today) b = today;
  if (a > b) a = b;
  if (daysBetween(a, b) > 366) a = addDays(b, -366);
  const days = useMemo(() => range(a, b), [a, b]);
  const x = useMemo(() => {
    const doses = new Map<string, Dose[]>();
    for (const y of d.doses) if (y.date >= a && y.date <= b) doses.set(y.date, [...(doses.get(y.date) ?? []), y]);
    return { doses, water: new Map(d.water.map((w) => [w.date, w.ml])), answers: new Map(d.checkins.map((c) => [c.date, c.answers])), levels: new Map(d.checkins.map((c) => [c.date, c.levels])) };
  }, [d, a, b]);
  const s = d.settings[0]!, u = s.waterUnit;
  const prompts = d.prompts.filter((p) => days.some((y) => x.answers.get(y)?.[p.id]?.length)).sort((p, q) => p.order - q.order);
  const logged = days.flatMap((y) => x.doses.get(y) ?? []), needed = oneOffTotals(logged), every1 = logged.filter((y) => !y.asNeeded), all = every1.filter((y) => !y.extra), extras = every1.length - all.length, n = (k: Dose['state']) => all.filter((y) => y.state === k).length;
  const taken = n('taken'), missed = n('missed'), unmarked = all.filter((y) => y.state === 'unmarked' && y.date < today).length;
  const drank = days.map((y) => x.water.get(y) ?? 0), wet = drank.filter(Boolean), total = drank.reduce((p, q) => p + q, 0);
  const full = days.filter((y) => { const c = checkInCount(d, y); return c.of && c.done >= c.of; }).length;
  const show = (w: What) => what === 'all' || what === w;

  // Up to a month: one bar per day. Longer: one per week.
  const step = days.length <= 31 ? 1 : 7;
  const groups = Array.from({ length: Math.ceil(days.length / step) }, (_, i) => days.slice(Math.max(0, days.length - (Math.ceil(days.length / step) - i) * step), days.length - (Math.ceil(days.length / step) - i - 1) * step));
  const label = (g: string[]) => (days.length <= 7 ? DAY[weekday(g[0]!)]! : shortDate(g[0]!));
  const per = step === 1 ? 'each day' : 'each week';

  // A line through every day of a month is mostly noise, so beyond two weeks it shows weekly averages.
  const lines = days.length <= 14 ? days.map((y) => [y]) : Array.from({ length: Math.ceil(days.length / 7) }, (_, i) => { const end = days.length - (Math.ceil(days.length / 7) - i - 1) * 7; return days.slice(Math.max(0, end - 7), end); });
  const linePer = days.length <= 14 ? 'each day' : 'average each week';

  const doseBars: Bar[] = groups.map((g) => { const q = g.flatMap((y) => x.doses.get(y) ?? []), c = (k: string) => q.filter((y) => !y.extra && y.state === k).length; return { label: label(g), parts: [{ v: c('taken'), c: 'var(--med)' }, { v: c('missed'), c: 'var(--missed)' }, { v: c('unmarked'), c: 'var(--rest)' }, { v: q.filter((y) => y.extra && !y.asNeeded).length, c: 'var(--extra)' }] }; });
  const waterBars: Bar[] = groups.map((g) => { const q = g.map((y) => x.water.get(y) ?? 0).filter(Boolean); return { label: label(g), parts: [{ v: q.length ? fromMl(q.reduce((p, r) => p + r, 0) / q.length, u) : 0, c: 'var(--water)' }] }; });
  const level = (p: Prompt, o: string) => { const l = days.map((y) => x.levels.get(y)?.[p.id]?.[o]).filter((v) => v !== undefined); return l.length ? Math.round((l.reduce((q, v) => q + v, 0) / l.length) * 10) / 10 : null; };
  const tally = (p: Prompt) => p.options.map((o) => ({ o, n: days.filter((y) => x.answers.get(y)?.[p.id]?.includes(o.id)).length })).filter((r) => r.n).sort((q, r) => r.n - q.n);

  return (
    <main>
      <header className="head wrap"><div><h1>Overview</h1><span className="sub">{shortDate(a)} to {shortDate(b)} {b.slice(0, 4)}</span></div>
        <label className="pick"><select aria-label="What to show" value={what} onChange={(e) => setWhat(e.target.value as What)}><option value="all">Everything</option><option value="doses">Doses</option><option value="mood">Symptoms & mood</option><option value="water">Water</option></select><Icon n="right" size={16} /></label></header>
      <section className="controls">
        <Seg label="Time range" value={span} options={[['7', 'Week'], ['30', 'Month'], ['90', '3 months'], ['custom', 'Custom']]} onChange={setSpan} />
        {span === 'custom' && <div className="two"><label className="field"><span>From</span><input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} /></label><label className="field"><span>To</span><input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} /></label></div>}
        <Seg label="View" value={view} options={[['charts', 'Charts'], ['calendar', 'Calendar'], ['summary', 'Summary']]} onChange={setView} />
      </section>

      {view === 'charts' && <section className="block" key={span === 'custom' ? 'custom' : span}>
        {show('doses') && <Panel title="Doses" sub={per} none={!every1.length && 'No doses in this time.'}>
          <Bars bars={doseBars} say={`${taken} taken, ${missed} missed`} />
          <Legend items={[['var(--med)', 'Taken'], ['var(--missed)', 'Missed'], ['var(--rest)', 'Not marked'], ...(extras ? [['var(--extra)', 'Extra'] as [string, string]] : [])]} /></Panel>}
        {show('doses') && needed.length > 0 && <Panel title="As needed" sub="times taken"><Counts color="var(--extra)" rows={needed.map((r) => [r.name, r.times])} /></Panel>}
        {show('mood') && (prompts.length ? prompts.map((p) => <Panel key={p.id} title={topic(p.text)} sub={p.type === 'multi' ? 'number of days' : linePer}>
          {p.type === 'single' ? <Levels p={p} groups={lines} label={label} get={(y) => x.answers.get(y)?.[p.id]?.[0]} /> : <><Counts rows={tally(p).map((r) => [r.o.label, r.n])} /><Strengths p={p} rows={tally(p).map((r) => ({ o: r.o, avg: level(p, r.o.id) })).filter((r) => r.avg !== null)} groups={lines} label={label} get={(y, o) => x.levels.get(y)?.[p.id]?.[o]} /></>}</Panel>)
          : <Panel title="Symptoms and mood" none="No check-ins in this time." />)}
        {show('water') && <Panel title="Water" sub={step === 1 ? `${u}, each day` : `${u}, daily average each week`} none={!total && 'No water logged in this time.'}>
          <Bars bars={waterBars} goal={s.goal ? fromMl(s.goal, u) : undefined} say={`${showMl(total, u)} in total`} />
          {s.goal && <Legend items={[['var(--water)', 'Water'], ['goal', `Goal, ${fromMl(s.goal, u)} ${u}`]]} />}</Panel>}
      </section>}

      {view === 'calendar' && <section className="block">
        <Legend items={what === 'all' ? [['var(--med)', 'All doses taken'], ['var(--mood)', 'Check-in done'], ['var(--water)', s.goal ? 'Water goal met' : 'Water logged']]
          : what === 'doses' ? [['var(--ok)', 'All taken'], ['var(--low)', 'Some missed'], ['var(--due)', 'Not all marked']]
          : what === 'mood' ? [['var(--ok)', 'Complete'], ['var(--track)', 'Started']] : [['var(--water)', s.goal ? 'Darker is closer to your goal' : 'Darker is more water']]} />
        {[...new Set(days.map((y) => y.slice(0, 7)))].reverse().map((m) => {
          const first = `${m}-01`, count2 = daysBetween(first, addDays(first, 31).slice(0, 7) + '-01');
          return (
            <div className="card pad" key={m}><h3>{month(first)} {m.slice(0, 4)}</h3>
              <div className="cal">{DAY.map((y) => <span key={y} className="sub">{y[0]}</span>)}{Array.from({ length: weekday(first) }, (_, i) => <span key={`x${i}`} />)}
                {range(first, addDays(first, count2 - 1)).map((y) => <Cell key={y} y={y} out={y < a || y > b} what={what} onClick={() => setDay(y)} d={d} q={(x.doses.get(y) ?? []).filter((r) => !r.extra)} ml={x.water.get(y) ?? 0} goal={s.goal} top={Math.max(...drank, 1)} feel={(() => { const p = d.prompts.find(hasFaces); const o = p && x.answers.get(y)?.[p.id]?.[0]; return o ? p.options.filter((r) => !r.hidden).findIndex((r) => r.id === o) : -1; })()} />)}
              </div></div>
          );
        })}
      </section>}

      {view === 'summary' && <section className="block">
        {show('doses') && <Panel title="Doses" none={!every1.length && 'No doses in this time.'}><Stats rows={[['Taken', `${taken} of ${taken + missed + unmarked}`, `${pct(taken, taken + missed + unmarked)}%`], ['Missed', String(missed)], ['Not marked', String(unmarked)], ...(extras ? [['Extra doses', String(extras)] as [string, string]] : [])]} /></Panel>}
        {show('doses') && needed.length > 0 && <Panel title="As needed"><Stats rows={needed.map((r) => [r.name, count(r.times, 'time'), `on ${count(r.days, 'day')}, last ${shortDate(r.last.date)}`])} /></Panel>}
        {show('mood') && <Panel title="Symptoms and mood" none={!prompts.length && 'No check-ins in this time.'}>
          <Stats rows={[['Complete check-ins', `${full} of ${count(days.length, 'day')}`], ...prompts.flatMap((p): [string, string, string?][] => {
            const t = tally(p).filter((r) => !r.o.none), none = tally(p).find((r) => r.o.none);
            if (p.type === 'multi') return [[topic(p.text), t.length ? t.slice(0, 3).map((r) => { const v = level(p, r.o.id); return `${r.o.label} (${count(r.n, 'day')}${v === null ? '' : `, average ${v} of 5`})`; }).join(', ') : 'None'], ...(none ? [[`Days with "${none.o.label}"`, String(none.n)] as [string, string]] : [])];
            const got = days.map((y) => p.options.findIndex((o) => o.id === x.answers.get(y)?.[p.id]?.[0])).filter((i) => i >= 0);
            return [[topic(p.text), `${p.options[Math.round(got.reduce((q, r) => q + r, 0) / got.length)]?.label} on average`, `Most often: ${t[0]?.o.label ?? none?.o.label}`]];
          })]} /></Panel>}
        {show('water') && <Panel title="Water" none={!total && 'No water logged in this time.'}><Stats rows={[['Total', showMl(total, u)], ['Average', showMl(total / (wet.length || 1), u), `over ${count(wet.length, 'day')} logged`], ...(s.goal ? [['Goal reached', `${drank.filter((q) => q >= s.goal!).length} of ${count(days.length, 'day')}`] as [string, string]] : [])]} /></Panel>}
      </section>}
      <button className="link" onClick={onSummary}><span className="grow"><b>Doctor summary</b><small>Turn this into a PDF for an appointment</small></span><Icon n="right" size={18} /></button>
      {day && <DaySheet d={d} day={day} onClose={() => setDay(null)} />}
    </main>
  );
}

const Panel = ({ title, sub, none, children }: { title: string; sub?: string; none?: string | false; children?: ReactNode }) => (
  <div className="card pad"><div className="title"><h3>{title}</h3>{!none && sub && <span className="sub">{sub}</span>}</div>{none ? <p className="lead">{none}</p> : children}</div>
);
const Legend = ({ items }: { items: [string, string][] }) => <ul className="legend">{items.map(([c, l]) => <li key={l}><i className={c === 'goal' ? 'goal' : ''} style={c === 'goal' ? undefined : { background: c }} />{l}</li>)}</ul>;
const Stats = ({ rows }: { rows: [string, string, string?][] }) => <dl className="stats">{rows.map(([k, v, more], i) => <div key={i}><dt>{k}</dt><dd>{v}{more && <small>{more}</small>}</dd></div>)}</dl>;
const Counts = ({ rows, color }: { rows: [string, number][]; color?: string }) => { const top = Math.max(...rows.map((r) => r[1])); return <ul className="counts">{rows.map(([l, n]) => <li key={l}><span>{l}</span><i><b style={{ width: `${(n / top) * 100}%`, background: color }} /></i><b>{n}</b></li>)}</ul>; };

const W = 310, H = 150, PAD = 34;
const every = (n: number) => (n <= 7 ? 1 : Math.ceil(n / 5));
const nice = (v: number) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((m) => m >= v - 1e-9)!; };

function Bars({ bars, goal, say }: { bars: Bar[]; goal?: number; say: string }) {
  const top = nice(Math.max(1e-6, goal ?? 0, ...bars.map((b) => b.parts.reduce((p, q) => p + q.v, 0)))), w = (W - PAD) / bars.length, bw = Math.min(26, w * 0.64);
  const y = (v: number) => H - (v / top) * (H - 10);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H + 22}`} role="img" aria-label={say}>
      {[0, top / 2, top].map((v) => <g key={v}><path className="grid" d={`M${PAD} ${y(v)}H${W}`} /><text x={PAD - 7} y={y(v) + 4} textAnchor="end">{+v.toFixed(2)}</text></g>)}
      {bars.map((b, i) => {
        let at = 0; const x = PAD + i * w + (w - bw) / 2, sum = b.parts.reduce((p, q) => p + q.v, 0);
        return (
          <g key={i}><clipPath id={`c${i}-${bars.length}-${say.length}`}><rect x={x} y={y(sum)} width={bw} height={H - y(sum) + 6} rx={Math.min(6, bw / 2)} /></clipPath>
            <g className="grow" style={{ '--d': `${i * Math.min(25, 300 / bars.length)}ms`, transformOrigin: `0 ${H}px` } as CSSProperties} clipPath={`url(#c${i}-${bars.length}-${say.length})`}>{b.parts.map((p, k) => { at += p.v; return p.v ? <rect key={k} x={x} y={y(at)} width={bw} height={y(at - p.v) - y(at)} style={{ fill: p.c }} /> : null; })}</g>
            {i % every(bars.length) === 0 && <text x={PAD + i * w + w / 2} y={H + 17} textAnchor="middle">{b.label}</text>}</g>
        );
      })}
      {goal && <path className="goal" d={`M${PAD} ${y(goal)}H${W}`} />}
    </svg>
  );
}

function Levels({ p, groups, label, get }: { p: Prompt; groups: string[][]; label: (g: string[]) => string; get: (d: string) => string | undefined }) {
  const used = p.options.filter((o) => !o.hidden || groups.flat().some((y) => get(y) === o.id));
  const list = p.faces ? used : [...used].reverse(); // the first option is best for mood, lowest for the rest
  const left = Math.min(110, Math.max(...list.map((o) => o.label.length)) * 6.6 + 12), gap = list.length > 1 ? (H - 24) / (list.length - 1) : 0, w = (W - left) / groups.length;
  const pts = groups.map((g, i) => { const v = g.map((y) => list.findIndex((o) => o.id === get(y))).filter((q) => q >= 0); return v.length ? { x: left + i * w + w / 2, y: 12 + (v.reduce((q, r) => q + r, 0) / v.length) * gap } : null; });
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H + 22}`} role="img" aria-label={`${p.text} ${pts.filter(Boolean).length} answers`}>
      {list.map((o, i) => <g key={o.id}><path className="grid" d={`M${left} ${12 + i * gap}H${W}`} /><text x={left - 8} y={16 + i * gap} textAnchor="end">{o.label.length > 15 ? o.label.slice(0, 14) + '…' : o.label}</text></g>)}
      {pts.map((q, i) => { const r = pts[i - 1]; return q && r ? <path key={i} className="line" pathLength={1} style={{ '--d': `${i * Math.min(40, 450 / pts.length)}ms` } as CSSProperties} d={`M${r.x} ${r.y}L${q.x} ${q.y}`} /> : null; })}
      {pts.map((q, i) => q && <circle key={i} className="dot" style={{ '--d': `${i * Math.min(40, 450 / pts.length)}ms` } as CSSProperties} cx={q.x} cy={q.y} r={groups.length > 14 ? 3.500 : 5.500} />)}
      {groups.map((g, i) => i % every(groups.length) === 0 && <text key={i} x={left + i * w + w / 2} y={H + 17} textAnchor="middle">{label(g)}</text>)}
    </svg>
  );
}

function Cell({ y, out, what, d, q, ml, goal, top, feel, onClick }: { y: string; out: boolean; what: What; d: Data; q: Dose[]; ml: number; goal: number | null; top: number; feel: number; onClick: () => void }) {
  if (out) return <span className="cell out">{+y.slice(8)}</span>;
  const all = q.length > 0 && q.every((x) => x.state === 'taken'), miss = q.some((x) => x.state === 'missed'), c = checkInCount(d, y), done = c.of > 0 && c.done >= c.of;
  const depth = ml ? 0.2 + 0.8 * Math.min(1, ml / (goal ?? top)) : 0;
  const bg = what === 'doses' ? (!q.length ? '' : all ? 'var(--ok)' : miss ? 'var(--low)' : 'var(--due)') : what === 'mood' ? (done ? 'var(--ok)' : c.done ? 'var(--track)' : '') : what === 'water' && ml ? `color-mix(in srgb, var(--water) ${depth * 100}%, var(--card))` : '';
  const say = what === 'all' ? [all && 'all doses taken', done && 'check-in done', ml && 'water logged'].filter(Boolean).join(', ') : '';
  return (
    <button className="cell" style={{ background: bg || undefined }} aria-label={`${longDate(y)}${say && `, ${say}`}`} onClick={onClick}>
      {+y.slice(8)}
      {what === 'all' && <span className="dots">{all && <i style={{ background: 'var(--med)' }} />}{done && <i style={{ background: 'var(--mood)' }} />}{(goal ? ml >= goal : ml > 0) && <i style={{ background: 'var(--water)' }} />}</span>}
      {what === 'doses' && q.length > 0 && <Icon n={all ? 'tick' : miss ? 'cross' : 'dash'} size={13} />}
      {what === 'mood' && feel >= 0 && <Face level={feel} size={18} />}
    </button>
  );
}

function DaySheet({ d, day, onClose }: { d: Data; day: string; onClose: () => void }) {
  const doses = d.doses.filter((x) => x.date === day).sort((a, b) => a.time.localeCompare(b.time)), entry = d.checkins.find((c) => c.date === day), a = entry?.answers ?? {}, lv = entry?.levels ?? {};
  const ml = d.water.find((w) => w.date === day)?.ml ?? 0, note = d.entries.find((e) => e.date === day)?.text.trim();
  return (
    <Sheet title={longDate(day)} onClose={onClose}>
      <h3>Doses</h3>{doses.length ? <Stats rows={doses.map((x) => [`${x.time} ${x.name}`, x.asNeeded ? 'As needed' : x.extra ? 'Extra' : x.state === 'taken' ? 'Taken' : x.state === 'missed' ? 'Missed' : 'Not marked', doseText(x)])} /> : <p className="lead">No doses.</p>}
      <h3>Symptoms and mood</h3><Stats rows={promptsOn(d, day).map((p) => [p.text, p.options.filter((o) => a[p.id]?.includes(o.id)).map((o) => (lv[p.id]?.[o.id] ? `${o.label} ${lv[p.id]![o.id]} of 5` : o.label)).join(', ') || 'Not answered'])} />
      <h3>Water</h3><p className="lead">{ml ? showMl(ml, d.settings[0]!.waterUnit) : 'None logged.'}</p>
      {note && <><h3>Logbook</h3><p className="lead note">{note}</p></>}
    </Sheet>
  );
}

const FIVE: Prompt = { id: 'five', text: '', type: 'single', faces: true, order: 0, from: '', options: ['5', '4', '3', '2', '1'].map((n) => ({ id: n, label: n })) };

/** How strong one symptom was over time, with 5 (severe) at the top. */
function Strengths({ p, rows, groups, label, get }: { p: Prompt; rows: { o: Prompt['options'][number]; avg: number | null }[]; groups: string[][]; label: (g: string[]) => string; get: (d: string, o: string) => number | undefined }) {
  const [pick, setPick] = useState('');
  const cur = rows.find((r) => r.o.id === pick) ?? rows[0];
  if (!cur) return null;
  return (
    <div className="strengths">
      <div className="title"><h3>How strong</h3><span className="sub">average {cur.avg} of 5</span></div>
      {rows.length > 1 && <div className="chips tight" role="group" aria-label={`Show strength for ${p.text}`}>{rows.map((r) => <button key={r.o.id} className="chip" aria-pressed={r === cur} onClick={() => setPick(r.o.id)}>{r.o.label}</button>)}</div>}
      <Levels key={cur.o.id} p={{ ...FIVE, text: `How strong ${cur.o.label} was.` }} groups={groups} label={label} get={(y) => get(y, cur.o.id)?.toString()} />
    </div>
  );
}
