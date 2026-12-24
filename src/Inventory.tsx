import { useState } from 'react';
import { type Data, type Med, type Schedule, isLow, refillBy, removeMed, saveMed, tidy } from './logic';
import { commit, getData } from './store';
import { DAY, DAYS, Field, Icon, Seg, Sheet, count, newId, num, shortDate } from './ui';

export const scheduleText = (s: Schedule) => {
  const when = s.type === 'daily' ? 'Every day' : s.type === 'interval' ? (s.every === 1 ? 'Every day' : `Every ${s.every} days`) : [...s.days].sort().map((x) => DAY[x]).join(', ');
  return `${when} at ${s.times.join(', ')}`;
};

export function Inventory({ d, today, time, adding, setAdding }: { d: Data; today: string; time: string; adding: boolean; setAdding: (b: boolean) => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  const [fill, setFill] = useState<string | null>(null);
  const meds = d.meds.filter((m) => !m.removed).sort((a, b) => a.name.localeCompare(b.name));
  const chosen = meds.find((m) => m.id === edit), refill = meds.find((m) => m.id === fill);
  return (
    <main>
      <header className="head"><div><h1>Inventory</h1><span className="sub">{count(meds.length, 'medication')}</span></div>
        <button className="pill-btn strong" onClick={() => setAdding(true)}><Icon n="plus" size={18} />Add</button></header>
      {!meds.length && <section className="card empty"><span className="badge calm"><Icon n="pill" /></span><h2>No medication yet</h2><p>Add each one with its dose, times and how much you have left.</p><button className="main" onClick={() => setAdding(true)}>Add medication</button></section>}
      <section className="block">
        {meds.map((m) => {
          const by = refillBy(d, m, today), low = isLow(m);
          return (
            <article className="card pad med" key={m.id}>
              <button className="med-top" onClick={() => setEdit(m.id)} aria-label={`Edit ${m.name}`}>
                <span className="grow"><b>{m.name}</b><small>{count(m.dose, m.unit)}. {scheduleText(m.schedule)}</small></span><Icon n="right" size={18} />
              </button>
              <div className="stock">
                <span><span className="big">{m.stock}</span> <small>{count(m.stock, m.unit).replace(/^\S+ /, '')} left</small></span>
                <button className="chip" onClick={() => setFill(m.id)}>+ Add stock</button>
              </div>
              <div className="stock foot"><span className="sub">{by === null ? 'Enough for over two years' : by <= today ? 'Refill needed now' : `Refill by ${shortDate(by)}${by.slice(0, 4) !== today.slice(0, 4) ? ` ${by.slice(0, 4)}` : ''}`}</span>{low && <span className="tag low">Running low</span>}</div>
            </article>
          );
        })}
      </section>
      {(adding || chosen) && <MedForm key={edit ?? 'new'} med={adding ? undefined : chosen} today={today} time={time} onClose={() => { setAdding(false); setEdit(null); }} />}
      {refill && <Refill m={refill} onClose={() => setFill(null)} />}
    </main>
  );
}

function Refill({ m, onClose }: { m: Med; onClose: () => void }) {
  const [v, set] = useState('');
  const n = num(v), ok = n > 0 && n <= 1e5;
  const add = () => {
    const now = getData().meds.find((x) => x.id === m.id)!;
    if (ok) { commit({ meds: [{ ...now, stock: tidy(now.stock + n) }] }).catch(() => {}); onClose(); }
  };
  return (
    <Sheet title={`Add ${m.name} stock`} onClose={onClose} action={<button className="main" disabled={!ok} onClick={add}>Add to stock</button>}>
      <Field label={`How many ${count(2, m.unit).slice(2)} did you get?`} hint={ok ? `You'll have ${count(tidy(m.stock + n), m.unit)}.` : `You have ${count(m.stock, m.unit)} now.`}><input inputMode="decimal" value={v} onChange={(e) => set(e.target.value)} /></Field>
    </Sheet>
  );
}

function MedForm({ med, today, time, onClose }: { med?: Med; today: string; time: string; onClose: () => void }) {
  const s = med?.schedule;
  const [name, setName] = useState(med?.name ?? '');
  const [unit, setUnit] = useState(med?.unit ?? 'tablet');
  const [dose, setDose] = useState(String(med?.dose ?? 1));
  const [stock, setStock] = useState(med ? String(med.stock) : '');
  const [low, setLow] = useState(String(med?.lowAt ?? 7));
  const [type, setType] = useState<Schedule['type']>(s?.type ?? 'daily');
  const [times, setTimes] = useState(s?.times ?? ['08:00']);
  const [days, setDays] = useState(s?.type === 'weekdays' ? s.days : []);
  const [every, setEvery] = useState(s?.type === 'interval' ? String(s.every) : '2');
  const [start, setStart] = useState(med?.start ?? today);
  const [sure, setSure] = useState(false);
  const [tried, setTried] = useState(false);

  const n = { dose: num(dose), stock: num(stock), low: num(low), every: num(every) }, clean = times.filter(Boolean);
  const error = !name.trim() ? 'Add a name.' : !unit.trim() ? 'Add a unit, such as tablet.' : !(n.dose > 0 && n.dose <= 1e4) ? 'Check the amount per dose.' : !(n.stock >= 0 && n.stock <= 1e5) ? 'Add how much you have left.'
    : !(n.low >= 0) ? 'Check the low-stock level.' : !clean.length ? 'Add at least one time.' : new Set(clean).size < clean.length ? 'Two of the times are the same.' : type === 'weekdays' && !days.length ? 'Pick at least one day.'
      : type === 'interval' && !(Number.isInteger(n.every) && n.every >= 1 && n.every <= 365) ? 'Check the number of days.' : type === 'interval' && !start ? 'Pick a starting day.' : '';
  const passed = !med && start <= today ? clean.filter((t) => t <= time) : [];

  const save = () => {
    setTried(true);
    if (error) return;
    const schedule: Schedule = type === 'daily' ? { type, times: clean } : type === 'weekdays' ? { type, times: clean, days } : { type, times: clean, every: n.every };
    const now = med && getData().meds.find((x) => x.id === med.id);
    // If a dose was marked while this form was open, keep that change unless she typed a new stock count.
    const left = now && stock === String(med.stock) ? now.stock : tidy(n.stock);
    commit(saveMed(getData(), { id: med?.id ?? newId(), name: name.trim(), unit: unit.trim(), dose: tidy(n.dose), stock: left, lowAt: tidy(n.low), schedule, start: type === 'interval' ? start : med && med.start <= today ? med.start : today, through: today }, today, time)).catch(() => {});
    onClose();
  };
  return (
    <Sheet title={med ? 'Edit medication' : 'Add medication'} onClose={onClose} action={<>{tried && error && <p className="error" role="alert">{error}</p>}<button className="main" onClick={save}>Save</button></>}>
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
        <Seg label="Schedule" value={type} options={[['daily', 'Every day'], ['weekdays', 'Set days'], ['interval', 'Every X days']]} onChange={setType} />
        {type === 'weekdays' && <div className="week">{DAY.map((x, i) => <button key={x} aria-label={DAYS[i]} aria-pressed={days.includes(i)} onClick={() => setDays(days.includes(i) ? days.filter((y) => y !== i) : [...days, i])}>{x.slice(0, 2)}</button>)}</div>}
        {type === 'interval' && <div className="two"><Field label="Days between"><input inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value)} /></Field><Field label={med ? 'Counted from' : 'First dose on'}><input type="date" value={start} min={med ? undefined : today} onChange={(e) => setStart(e.target.value)} /></Field></div>}
        {times.map((t, i) => (
          <div className="edit" key={i}><input type="time" aria-label={`Time ${i + 1}`} value={t} onChange={(e) => setTimes(times.map((x, k) => (k === i ? e.target.value : x)))} />
            {times.length > 1 && <button className="round flat" aria-label={`Remove time ${i + 1}`} onClick={() => setTimes(times.filter((_, k) => k !== i))}><Icon n="cross" size={18} /></button>}</div>
        ))}
        <button className="soft" onClick={() => setTimes([...times, ''])}><Icon n="plus" size={18} />Add a time</button>
        {passed.length > 0 && <small>{passed.join(' and ')} has already passed, so tracking starts with the next dose.</small>}
      </fieldset>
      <Field label="Warn me when I'm down to" hint={`${count(isNaN(n.low) ? 0 : n.low, unit || 'unit')} left`}><input inputMode="decimal" value={low} onChange={(e) => setLow(e.target.value)} /></Field>
      {med && (sure ? (
        <div className="confirm"><p>Remove {med.name}? Doses you've marked stay in your history. Unmarked ones are deleted.</p><div className="row"><button className="soft" onClick={() => setSure(false)}>Keep it</button><button className="soft warn" onClick={() => { commit(removeMed(getData(), med.id)).catch(() => {}); onClose(); }}>Remove</button></div></div>
      ) : <button className="text wide warn" onClick={() => setSure(true)}>Remove this medication</button>)}
    </Sheet>
  );
}
