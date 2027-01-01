import { useRef, useState } from 'react';
import { type Data, type Med, type Schedule, isLow, isPaused, lowDaysOf, needFor, refillBy, removeMed, supplyOf, isDue, addDays, range, saveMed, setPause, tidy, weekday } from './logic';
import { commit, getData, takeBack } from './store';
import { RefillDay, dateText, pausedText, useOrder } from './RefillDay';
import { useLink } from './link';
import { useCount } from './motion';
import { DAY, DAYS, Field, Icon, Seg, Sheet, count, newId, num } from './ui';

export const scheduleText = (s: Schedule) => {
  const when = s.type === 'daily' ? 'Every day' : s.type === 'cycle' ? `${count(s.on, 'day')} on, ${count(s.off, 'day')} off,` : s.type === 'interval' ? (s.every === 1 ? 'Every day' : `Every ${s.every} days`) : [...s.days].sort().map((x) => DAY[x]).join(', ');
  return `${when} at ${s.times.join(', ')}`;
};

export function Inventory({ d, today, time, adding, setAdding, toast }: { toast: (t: string, undo?: () => void) => void; d: Data; today: string; time: string; adding: boolean; setAdding: (b: boolean) => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  const [fill, setFill] = useState<string | null>(null);
  const [rest, setRest] = useState<string | null>(null);
  const order = useOrder(), meds = order.sort(d.meds.filter((m) => !m.removed).map((m) => { const by = refillBy(d, m, today); return { ...m, by, need: by ? needFor(m, by) : 0, days: supplyOf(m), paused: isPaused(m, today) ? m.pause : undefined }; }));
  const chosen = meds.find((m) => m.id === edit), refill = meds.find((m) => m.id === fill), resting = meds.find((m) => m.id === rest);
  return (
    <main>
      <header className="head"><div><h1>Inventory</h1><span className="sub">{count(meds.length, 'medicine')}</span></div>
        <button className="pill-btn strong" onClick={() => setAdding(true)}><Icon n="plus" size={18} />Add</button></header>
      {!meds.length && <section className="card empty"><span className="badge calm"><Icon n="pill" /></span><h2>No medicines yet</h2><p>Add each one with its dose, times and how much you have left.</p><button className="main" onClick={() => setAdding(true)}>Add a medicine</button></section>}
      <RefillDay items={meds} today={today} />
      <section className="block">
        {meds.length > 1 && order.control}
        {meds.map((m) => {
          const by = m.by, low = isLow(d, m, today);
          return (
            <article className={`card pad med ${m.paused ? 'paused' : ''}`} key={m.id}>
              <button className="med-top" onClick={() => setEdit(m.id)} aria-label={`Edit ${m.name}`}>
                <span className="grow"><b>{m.name}</b><small>{count(m.dose, m.unit)}. {scheduleText(m.schedule)}</small>{m.note && <small className="own">{m.note}</small>}</span>{low && <span className="tag low">Running low</span>}<Icon n="right" size={18} />
              </button>
              <div className="stock">
                <span><Stock n={m.stock} /> <small>{count(m.stock, m.unit).replace(/^\S+ /, '')} left</small></span>
                <button className="chip" onClick={() => setFill(m.id)}>+ Add stock</button>
              </div>
              <div className="stock foot"><span className="sub">{m.paused ? pausedText(m.paused, today) : m.pause ? `Pauses on ${dateText(m.pause.from, today)}` : by === null ? 'Enough for over two years' : by <= today ? 'Needed now' : `Lasts until ${dateText(by, today)}`}</span><button className="chip line" aria-label={`${m.paused ? 'Resume' : 'Pause'} ${m.name}`} onClick={() => setRest(m.id)}>{m.paused ? 'Resume' : 'Pause'}</button></div>
            </article>
          );
        })}
      </section>
      {(adding || chosen) && <MedForm key={edit ?? 'new'} med={adding ? undefined : chosen} today={today} time={time} onClose={() => { setAdding(false); setEdit(null); }} />}
      {resting && <PauseSheet m={getData().meds.find((x) => x.id === resting.id)!} today={today} time={time} onClose={() => setRest(null)} toast={toast} />}
      {refill && <Refill m={refill} onClose={() => setFill(null)} toast={toast} />}
    </main>
  );
}

function Stock({ n }: { n: number }) {
  const now = useCount(n);
  return <span className="big">{now === n ? n : Math.round(now)}</span>;
}

function Refill({ m, onClose, toast }: { m: Med; onClose: () => void; toast: (t: string, undo?: () => void) => void }) {
  const start = m.lastFill ? String(m.lastFill) : '', [v, set] = useState(start);
  const n = num(v), ok = n > 0 && n <= 1e5;
  const add = () => {
    const now = getData().meds.find((x) => x.id === m.id)!;
    if (ok) { commit({ meds: [{ ...now, stock: tidy(now.stock + n), lastFill: n }] }).catch(() => {}); toast(`${count(n, m.unit)} added to ${m.name}`, () => takeBack(m.id, n)); onClose(); }
  };
  return (
    <Sheet title={`Add ${m.name} stock`} onClose={onClose} action={<button className="main" disabled={!ok} onClick={add}>Add to stock</button>}>
      <Field label={`How many ${count(2, m.unit).slice(2)} did you get?`} hint={ok ? `${v === start ? 'Same as last time. ' : ''}You'll have ${count(tidy(m.stock + n), m.unit)}.` : `You have ${count(m.stock, m.unit)} now.`}><input inputMode="decimal" value={v} onChange={(e) => set(e.target.value)} /></Field>
    </Sheet>
  );
}

/** A break from one medicine: when it starts, and when she's back on it. */
function PauseSheet({ m, today, time, onClose, toast }: { m: Med; today: string; time: string; onClose: () => void; toast: (t: string, undo?: () => void) => void }) {
  const on = isPaused(m, today), was = m.pause;
  const [from, setFrom] = useState(was?.from ?? today), [ends, setEnds] = useState<'date' | 'open'>(was && !was.until ? 'open' : 'date'), [until, setUntil] = useState(was?.until ?? '');
  const [tried, setTried] = useState(false), state = JSON.stringify([from, ends, until]), first = useRef(state);
  const error = !from || (!on && from < today) ? 'Pick today or a later day to start.' : from > addDays(today, 730) ? 'Check the first day off.' : ends === 'open' ? '' : !until ? "Pick the day you're back on it." : until <= from || until <= today ? 'The day back must be after the first day off.' : until > addDays(today, 730) ? 'Check the day back.' : '';
  const open = getData().doses.filter((x) => x.medId === m.id && x.date === today && x.state === 'unmarked' && !x.extra);
  const apply = (pause: Med['pause'] | null, text: string) => {
    const before = getData(), old = before.meds.find((x) => x.id === m.id)!, c = setPause(before, m.id, pause ?? null, today, time), had = new Set(before.doses.map((x) => x.id));
    commit(c).catch(() => {});
    toast(text, () => {
      // Puts the break and today's doses back as they were, but keeps stock and anything marked since.
      const now = getData(), cur = now.meds.find((x) => x.id === m.id)!, { pause: _p, ...rest } = cur, have = new Set(now.doses.map((x) => x.id));
      commit({ meds: [{ ...rest, start: old.start, ...(old.pause ? { pause: old.pause } : {}) }], doses: before.doses.filter((x) => c.dropDoses.includes(x.id) && !have.has(x.id)), dropDoses: c.doses.filter((x) => !had.has(x.id) && now.doses.find((y) => y.id === x.id)?.state === 'unmarked').map((x) => x.id) }).catch(() => {});
    });
    onClose();
  };
  const save = () => {
    setTried(true);
    if (error) return;
    const p = { from, ...(ends === 'date' ? { until } : {}) };
    apply(p, from > today ? `${m.name} pauses on ${dateText(from, today)}` : p.until ? `${m.name} paused until ${dateText(p.until, today)}` : `${m.name} paused`);
  };
  return (
    <Sheet title={on ? `${m.name} is paused` : `Pause ${m.name}`} onClose={onClose} dirty={state !== first.current} action={<>{tried && error && <p className="error" role="alert">{error}</p>}{on && state === first.current ? <button className="main" onClick={() => apply(null, `${m.name} is back on`)}>Resume today</button> : <button className="main" onClick={save}>{was ? 'Save changes' : 'Pause'}</button>}</>}>
      <p className="lead">{on ? `Paused since ${dateText(from, today)}. ` : ''}No doses or reminders while it's paused. Your stock and history stay as they are.</p>
      {!on && <Field label="First day off" hint={from === today && open.length ? `Today's ${open.length === 1 ? 'unmarked dose goes' : 'unmarked doses go'} away. Mark ${open.length === 1 ? 'it' : 'them'} first if you've taken ${open.length === 1 ? 'it' : 'them'}.` : undefined}><input type="date" value={from} min={today} onChange={(e) => setFrom(e.target.value)} /></Field>}
      <fieldset className="rows"><legend>When it ends</legend>
        <Seg label="When it ends" value={ends} options={[['date', 'On a date'], ['open', 'When I resume it']]} onChange={setEnds} />
        {ends === 'date' ? <Field label="First day back on it" hint="It restarts by itself. Home tells you a week before."><input type="date" value={until} min={addDays(from > today ? from : today, 1)} onChange={(e) => setUntil(e.target.value)} /></Field> : <small>It stays paused until you tap Resume here.</small>}
      </fieldset>
      {was && !on && <button className="text wide" onClick={() => apply(null, `${m.name} won't be paused`)}>Cancel this pause</button>}
    </Sheet>
  );
}

function MedForm({ med, today, time, onClose }: { med?: Med; today: string; time: string; onClose: () => void }) {
  const s = med?.schedule;
  const [name, setName] = useState(med?.name ?? '');
  const [unit, setUnit] = useState(med?.unit ?? 'tablet');
  const [dose, setDose] = useState(String(med?.dose ?? 1));
  const [stock, setStock] = useState(med ? String(med.stock) : '');
  const [low, setLow] = useState(String(med ? lowDaysOf(med) : 7));
  const [supply, setSupply] = useState(String(med ? supplyOf(med) : 30)), [own, setOwn] = useState(!['28', '30'].includes(supply));
  const [note, setNote] = useState(med?.note ?? '');
  const [type, setType] = useState<Schedule['type']>(s?.type ?? 'daily');
  const [times, setTimes] = useState(s?.times ?? ['08:00']);
  const [days, setDays] = useState(s?.type === 'weekdays' ? s.days : []);
  const [every, setEvery] = useState(s?.type === 'interval' ? String(s.every) : '2');
  const [on, setOn] = useState(s?.type === 'cycle' ? String(s.on) : '2');
  const [off, setOff] = useState(s?.type === 'cycle' ? String(s.off) : '1');
  const [start, setStart] = useState(med?.start ?? today);
  const [hidden, setHidden] = useState(!!med?.hidden);
  const sharing = !!useLink()?.family;
  const [sure, setSure] = useState(false);
  const [tried, setTried] = useState(false);

  const anchored = type === 'interval' || type === 'cycle';
  const n = { dose: num(dose), stock: num(stock), low: num(low), supply: num(supply), every: num(every), on: num(on), off: num(off) }, clean = times.filter(Boolean);
  const error = !name.trim() ? 'Add a name.' : !unit.trim() ? 'Add a unit, such as tablet.' : !(n.dose > 0 && n.dose <= 1e4) ? 'Check the amount per dose.' : !(n.stock >= 0 && n.stock <= 1e5) ? 'Add how much you have left.'
    : !(Number.isInteger(n.low) && n.low >= 0 && n.low <= 90) ? 'Check the days of warning.' : !(Number.isInteger(n.supply) && n.supply >= 1 && n.supply <= 365) ? 'Check how many days a refill lasts.' : !clean.length ? 'Add at least one time.' : new Set(clean).size < clean.length ? 'Two of the times are the same.' : type === 'weekdays' && !days.length ? 'Pick at least one day.'
      : type === 'interval' && !(Number.isInteger(n.every) && n.every >= 1 && n.every <= 365) ? 'Check the number of days.'
        : type === 'cycle' && ![n.on, n.off].every((x) => Number.isInteger(x) && x >= 1 && x <= 180) ? 'Check the days on and off.' : anchored && !start ? 'Pick a starting day.' : '';
  const schedule: Schedule = type === 'daily' ? { type, times: clean } : type === 'weekdays' ? { type, times: clean, days } : type === 'cycle' ? { type, times: clean, on: n.on, off: n.off } : { type, times: clean, every: n.every };
  const plan = { schedule, start: anchored ? start : today };
  const passed = !med && !error && isDue(plan, today) ? clean.filter((t) => t <= time) : [];
  const preview = anchored && start && (type === 'cycle' ? n.on >= 1 && n.off >= 1 : n.every >= 1);

  const state = JSON.stringify([name, unit, dose, stock, low, type, times, days, every, on, off, start, hidden, note, supply]), first = useRef(state);
  const save = () => {
    setTried(true);
    if (error) return;
    const now = med && getData().meds.find((x) => x.id === med.id);
    // If a dose was marked while this form was open, keep that change unless she typed a new stock count.
    const left = now && stock === String(med.stock) ? now.stock : tidy(n.stock);
    commit(saveMed(getData(), { id: med?.id ?? newId(), name: name.trim(), unit: unit.trim(), dose: tidy(n.dose), stock: left, lowAt: med?.lowAt ?? 7, lowDays: n.low, supply: n.supply, ...(med?.lastFill ? { lastFill: med.lastFill } : {}), ...(note.trim() ? { note: note.trim() } : {}), schedule, start: anchored ? start : med && med.start <= today ? med.start : today, through: today, ...(hidden ? { hidden: true } : {}), ...(now?.pause ? { pause: now.pause } : {}) }, today, time)).catch(() => {});
    onClose();
  };
  return (
    <Sheet title={med ? 'Edit medicine' : 'Add a medicine'} dirty={state !== first.current} onClose={onClose} action={<>{tried && error && <p className="error" role="alert">{error}</p>}<button className="main" onClick={save}>Save</button></>}>
      <Field label="Name"><input value={name} maxLength={60} autoCapitalize="words" autoCorrect="off" onChange={(e) => setName(e.target.value)} /></Field>
      <fieldset className="rows"><legend>What you count</legend>
        <div className="chips">{['tablet', 'capsule', 'ml', 'drop', 'puff'].map((x) => <button key={x} className="chip" aria-pressed={unit === x} onClick={() => setUnit(x)}>{x}</button>)}</div>
        <input aria-label="Other unit" placeholder="Or type your own" maxLength={20} value={['tablet', 'capsule', 'ml', 'drop', 'puff'].includes(unit) ? '' : unit} onChange={(e) => setUnit(e.target.value.toLowerCase())} />
      </fieldset>
      <div className="two">
        <Field label="Amount per dose"><input inputMode="decimal" value={dose} onChange={(e) => setDose(e.target.value)} /></Field>
        <Field label="Left right now"><input inputMode="decimal" value={stock} onChange={(e) => setStock(e.target.value)} /></Field>
      </div>
      <fieldset className="rows"><legend>When you take it</legend>
        <Seg label="Schedule" value={type} options={[['daily', 'Daily'], ['weekdays', 'Set days'], ['interval', 'Every X'], ['cycle', 'On & off']]} onChange={setType} />
        {type === 'weekdays' && <div className="week">{DAY.map((x, i) => <button key={x} aria-label={DAYS[i]} aria-pressed={days.includes(i)} onClick={() => setDays(days.includes(i) ? days.filter((y) => y !== i) : [...days, i])}>{x.slice(0, 2)}</button>)}</div>}
        {type === 'interval' && <div className="two"><Field label="Days between"><input inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value)} /></Field><Field label="A day you take it"><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field></div>}
        {type === 'cycle' && <><div className="two"><Field label="Days on"><input inputMode="numeric" value={on} onChange={(e) => setOn(e.target.value)} /></Field><Field label="Days off"><input inputMode="numeric" value={off} onChange={(e) => setOff(e.target.value)} /></Field></div>
          <Field label="First day on" hint="If you're partway through, pick the day this round started."><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field></>}
        {preview && <div className="plan" role="img" aria-label={`Next 7 days: ${range(today, addDays(today, 6)).map((x) => `${DAYS[weekday(x)]} ${isDue(plan, x) ? 'take' : 'off'}`).join(', ')}`}>
          {range(today, addDays(today, 6)).map((x) => <span key={x} className={isDue(plan, x) ? 'yes' : ''}><small>{DAY[weekday(x)]}</small><i>{isDue(plan, x) ? <Icon n="tick" size={16} /> : 'Off'}</i></span>)}</div>}
        {times.map((t, i) => (
          <div className="edit" key={i}><input type="time" aria-label={`Time ${i + 1}`} value={t} onChange={(e) => setTimes(times.map((x, k) => (k === i ? e.target.value : x)))} />
            {times.length > 1 && <button className="round flat" aria-label={`Remove time ${i + 1}`} onClick={() => setTimes(times.filter((_, k) => k !== i))}><Icon n="cross" size={18} /></button>}</div>
        ))}
        <button className="soft" onClick={() => setTimes([...times, ''])}><Icon n="plus" size={18} />Add a time</button>
        {passed.length > 0 && <small>{passed.join(' and ')} has already passed, so tracking starts with the next dose.</small>}
      </fieldset>
      <Field label="Notes (optional)" hint={'Such as the strength, what it\'s for or "take with food". Family can\'t see this.'}><input value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} /></Field>
      <fieldset className="rows"><legend>One refill lasts</legend>
        <Seg label="One refill lasts" value={own ? 'own' : supply} options={[['28', '28 days'], ['30', '30 days'], ['own', 'Other']]} onChange={(v) => { setOwn(v === 'own'); if (v !== 'own') setSupply(v); }} />
        {own && <Field label="Number of days"><input inputMode="numeric" value={supply} onChange={(e) => setSupply(e.target.value)} /></Field>}
        <small>Used to work out how much to buy.</small>
      </fieldset>
      <Field label="Days of warning before it runs out" hint="You'll see Running low when this many days are left."><input inputMode="numeric" value={low} onChange={(e) => setLow(e.target.value)} /></Field>
      {sharing && <button className="switch" role="switch" aria-checked={!hidden} onClick={() => setHidden(!hidden)}><span className="grow"><b>Show in the family view</b><small>{hidden ? 'Only you can see this one' : 'Family can see its name, stock and doses'}</small></span><i /></button>}
      {med && (sure ? (
        <div className="confirm"><p>Remove {med.name}? Doses you've marked stay in your history. Unmarked ones are deleted.</p><div className="row"><button className="soft" onClick={() => setSure(false)}>Keep it</button><button className="soft warn" onClick={() => { commit(removeMed(getData(), med.id)).catch(() => {}); onClose(); }}>Remove</button></div></div>
      ) : <button className="text wide warn" onClick={() => setSure(true)}>Remove this medicine</button>)}
    </Sheet>
  );
}
