import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { type Data, type Dose, addDays, addExtra, addOneOff, byTime, checkInCount, dosesOn, forgetOneOff, fromMl, isLow, lastTaken, lowAtRestart, markDose, markDoses, removeExtra, restartingSoon, waterOn, weekday } from './logic';
import { backupLate, settleBought, useBought, useLink } from './link';
import { calm, useCount, useJust } from './motion';
import { commit, getData, takeBack } from './store';
import { DAY, Field, Icon, Sheet, count, doseText, longDate, newId, num, settle, shortDate } from './ui';

type Go = (tab: 'track' | 'pill') => void;
const mark = (id: string, s: Dose['state']) => commit(markDose(getData(), id, s)).catch(() => {});

/** What each ring last showed today, so it moves from there. Empty when the app has just been opened. */
let shown: { day: string; rings: Record<string, { n: number; f: number }> } = { day: '', rings: {} };
export const refillRings = () => { shown = { day: '', rings: {} }; };

function Ring({ n, fmt = String, of, label, f, color, i, day, onClick }: { n: number; fmt?: (n: number) => string; of: string; label: string; f: number; color: string; i: number; day: string; onClick?: () => void }) {
  const p = Math.max(0, Math.min(1, f));
  // Opening the app fills the rings one after another. Coming back to Home moves only what has changed.
  const [start] = useState(() => (shown.day === day ? shown.rings[label] : undefined));
  const [fill, setFill] = useState(calm() ? p : start?.f ?? 0), [wait, setWait] = useState(start ? 150 : 120 + i * 110);
  const count = useCount(n, { from: calm() ? n : start?.n ?? 0, ms: 850, wait });
  const [full, setFull] = useState(false);
  useEffect(() => {
    const was = shown.day === day ? shown.rings[label] : undefined;
    if (shown.day !== day) shown = { day, rings: {} };
    shown.rings[label] = { n, f: p };
    setFull(!!was && was.f < 1 && p >= 1);
    const r = requestAnimationFrame(() => setFill(p)), t = setTimeout(() => setWait(0), 1300);
    return () => { cancelAnimationFrame(r); clearTimeout(t); };
  }, [n, p]);
  return (
    <button className="ring" onClick={onClick} aria-label={`${label}: ${fmt(n)} ${of}`}>
      <span className={`dial ${full ? 'full' : ''}`} style={{ '--ring': color } as CSSProperties}>
        <svg aria-hidden="true" viewBox="0 0 108 108"><circle cx="54" cy="54" r="43" /><circle cx="54" cy="54" r="43" style={{ stroke: color, strokeDasharray: `${fill * 270.2} 270.2`, opacity: fill ? 1 : 0, transitionDelay: `${wait}ms` }} /></svg>
        <span className="hub"><b>{count === n ? fmt(n) : fmt(n % 1 || n > 20 ? count : Math.round(count))}</b><small>{of}</small></span>
      </span>
      {label}
    </button>
  );
}

export function Home({ d, opens, today, time, go, toast, onSettings, onLink, onAddMed, onDoses, jump }: { d: Data; opens: number; onDoses: () => void; jump: number; today: string; time: string; go: Go; toast: (t: string, undo?: () => void) => void; onSettings: () => void; onLink: () => void; onAddMed: () => void }) {
  const link = useLink(), bought = useBought();
  const [shop, setShop] = useState(false);
  const [last, setLast] = useState<{ id: string; state: Dose['state'] }[]>([]);
  const [pick, setPick] = useState<string | null>(null);
  const [late, setLate] = useState(false);
  const [extra, setExtra] = useState(false);
  const [open, setOpen] = useState(jump > 0);
  const [early, setEarly] = useState(false);
  const s = d.settings[0]!, meds = d.meds.filter((m) => !m.removed);
  const list = dosesOn(d, today), doses = list.filter((x) => !x.extra), next = doses.find((x) => x.state === 'unmarked');
  // Everything at the same time as the next dose. Marked ones stay in the card, so rows never move under her finger.
  const group = next ? doses.filter((x) => x.time === next.time) : [], left = group.filter((x) => x.state === 'unmarked');
  const taken = doses.filter((x) => x.state === 'taken').length, missed = doses.filter((x) => x.state === 'missed').length;
  const earlier = d.doses.filter((x) => x.state === 'unmarked' && x.date < today).sort(byTime).reverse();
  const c = checkInCount(d, today), ml = waterOn(d, today), back = restartingSoon(d, today), low = meds.filter((m) => isLow(d, m, today) && !back.includes(m));
  const hour = +time.slice(0, 2), chosen = list.find((x) => x.id === pick);
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const unit = s.waterUnit === 'fl oz' ? 'oz' : s.waterUnit;

  const noteOf = (x: Dose) => d.meds.find((m) => m.id === x.medId)?.note ?? '';
  const act = (x: Dose, to: Dose['state']) => { if (x.state !== to) { setLast([{ id: x.id, state: x.state }]); mark(x.id, to); } };
  // The next dose slides in under her finger, so a double tap must not mark that one too.
  const lastTap = useRef(-1e9);
  const once = (wait: number, f: () => void) => {
    const t = performance.now();
    if (t - lastTap.current < wait) return;
    lastTap.current = t;
    f();
  };
  const tap = (x: Dose, to: Dose['state']) => once(800, () => act(x, to));
  const heroKey = group.length > 1 ? next!.time : next?.id ?? '', shownKey = useRef(heroKey), firstKey = useRef(heroKey);
  const slide = heroKey === firstKey.current ? '' : 'slide', finished = useJust(doses.length > 0 && !next);
  useEffect(() => { if (shownKey.current !== heroKey) { shownKey.current = heroKey; lastTap.current = performance.now(); setOpen(false); setEarly(false); settle(); } }, [heroKey]);
  useEffect(() => { if (jump) { setOpen(true); setPick(null); setLate(false); setExtra(false); setShop(false); } }, [jump]);
  const tapRow = (x: Dose, to: Dose['state']) => { if (performance.now() - lastTap.current >= 800) act(x, x.state === to ? 'unmarked' : to); };
  const takeAll = () => once(800, () => {
    setLast(left.map((x) => ({ id: x.id, state: 'unmarked' })));
    commit(markDoses(getData(), left.map((x) => ({ id: x.id, state: 'taken' })))).catch(() => {});
  });
  const undo = last.length > 0 && last.every((l) => doses.some((x) => x.id === l.id));
  const due = next && next.time <= time;
  // Within an hour of its time counts as on time. Any earlier and the button asks first, so a stray tap can't log a dose.
  const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3), tooEarly = !!next && mins(next.time) - mins(time) > 60;
  const allOf = (n: number) => (n === 2 ? 'Both taken' : `All ${n} taken`);
  const askEarly = next && (
    <div className="early" role="group" aria-label="Taken early?"><p>{group.length > 1 ? 'These are' : 'This is'} due at {next.time}. Taken already?</p>
      <div className="row"><button className="miss" onClick={() => setEarly(false)}>Not yet</button><button className="take" onClick={() => (group.length > 1 ? takeAll() : tap(next, 'taken'))}><Icon n="tick" size={20} />Yes, taken</button></div></div>
  );


  return (
    <main>
      <header className="head">
        <div><span className="sub">{longDate(today)}</span><h1>{hello}{s.name && `, ${s.name}`}</h1></div>
        <button className="round" aria-label="Settings" onClick={onSettings}><Icon n="settings" /></button>
      </header>

      <section key={opens} className="rings" aria-label="Today at a glance">
        <Ring i={0} day={today} label="Doses taken" n={taken} of={`of ${doses.length}`} f={doses.length ? taken / doses.length : 0} color="var(--med)" onClick={onDoses} />
        <Ring i={1} day={today} label="Water" n={ml} fmt={(n) => String(fromMl(n, s.waterUnit))} of={s.goal ? `of ${fromMl(s.goal, s.waterUnit)} ${unit}` : unit} f={s.goal ? ml / s.goal : 0} color="var(--water)" onClick={() => go('track')} />
        <Ring i={2} day={today} label="Check-in" n={c.done} of={`of ${c.of}`} f={c.of ? c.done / c.of : 0} color="var(--mood)" onClick={() => go('track')} />
      </section>

      <section className="hero" aria-live="polite">
        <div className="capsule" aria-hidden="true" />
        {next && group.length > 1 ? (
          <div key={heroKey} className={`hero-in ${slide}`}>
            <div>
              <span className={`tag ${due ? 'due' : ''}`}>{due ? 'Due now' : 'Next up'}, {next.time}</span>
              <button className="fold" aria-expanded={open} aria-controls="group" onClick={() => setOpen(!open)}>
                <span className="grow"><b>{group.length} medicines</b>{!open && <span className="names">{group.map((x) => x.name).join(', ')}</span>}</span>
                <span className="fold-icon"><Icon n="right" size={20} /></span>
              </button>
              {open && <ul id="group" className="group-list">{group.map((x) => (
                <li key={x.id} className={x.state}>
                  <span className="grow"><b>{x.name}</b><small>{doseText(x)}{noteOf(x) && `. ${noteOf(x)}`}</small></span>
                  <button aria-label={`${x.name}: taken`} aria-pressed={x.state === 'taken'} onClick={() => tapRow(x, 'taken')}><Icon n="tick" size={20} /></button>
                  <button aria-label={`${x.name}: missed`} aria-pressed={x.state === 'missed'} onClick={() => tapRow(x, 'missed')}><Icon n="cross" size={18} /></button>
                </li>))}</ul>}
            </div>
            {early && tooEarly ? askEarly : <button className={`take ${tooEarly ? 'later' : ''}`} onClick={() => (tooEarly ? setEarly(true) : takeAll())}>{!tooEarly && <Icon n="tick" size={20} />}{tooEarly ? 'Taken early?' : left.length === group.length ? allOf(group.length) : left.length === 1 ? 'Last one taken' : `Other ${left.length} taken`}</button>}
          </div>
        ) : next ? (
          <div key={next.id} className={`hero-in ${slide}`}>
            <div>
              <span className={`tag ${due ? 'due' : ''}`}>{due ? 'Due now' : 'Next up'}, {next.time}</span>
              <h2>{next.name}</h2><p>Take {doseText(next)}{noteOf(next) && `. ${noteOf(next)}`}</p>
            </div>
            {early && tooEarly ? askEarly : tooEarly ? <button className="take later" onClick={() => setEarly(true)}>Taken early?</button> : <div className="row">
              <button className="take" onClick={() => tap(next, 'taken')}><Icon n="tick" size={20} />Taken</button>
              <button className="miss" onClick={() => tap(next, 'missed')}>Missed</button>
            </div>}
          </div>
        ) : !meds.length ? (
          <div className="hero-in">
            <div><h2>Add your first medicine</h2><p>Your doses for the day will show up here.</p></div>
            <div className="row"><button className="take" onClick={onAddMed}><Icon n="plus" size={20} />Add a medicine</button></div>
          </div>
        ) : (
          <div className={`hero-in end ${slide}`}>
            {doses.length > 0 && <span className={`seal ${finished ? 'draw' : ''}`}><Icon n="tick" size={26} /></span>}
            <h2>{doses.length ? "That's today's doses" : 'No doses today'}</h2>
            {doses.length > 0 && <p>{missed ? `${taken} taken, ${missed} missed` : allOf(taken)}</p>}
          </div>
        )}
      </section>

      {(earlier.length > 0 || low.length > 0 || back.length > 0) && (
        <section className="card todo" aria-label="Needs attention">
          {earlier.length > 0 && <button onClick={() => setLate(true)}><span className="badge due"><Icon n="pill" size={18} /></span><b className="grow">{count(earlier.length, 'earlier dose')} not marked</b><Icon n="right" size={18} /></button>}
          {low.length > 0 && <button onClick={() => go('pill')}><span className="badge"><Icon n="jar" size={18} /></span><b className="grow">{low.length === 1 ? `${low[0]!.name} is running low` : `${low.length} medicines running low`}</b><Icon n="right" size={18} /></button>}
          {back.map((m) => <button key={m.id} onClick={() => go('pill')}><span className="badge calm"><Icon n="pause" size={18} /></span><span className="grow"><b>{m.name} restarts {m.pause!.until === addDays(today, 1) ? 'tomorrow' : `on ${DAY[weekday(m.pause!.until!)]} ${shortDate(m.pause!.until!)}`}</b>{lowAtRestart(d, m, today) && <small>{m.stock < m.dose ? `Not enough left for a dose` : `Only ${count(m.stock, m.unit)} left`}</small>}</span><Icon n="right" size={18} /></button>)}
        </section>
      )}

      {bought.length > 0 && (
        <button className="card notice" onClick={() => setShop(true)}>
          <span className="badge good"><Icon n="bag" /></span>
          <span className="grow"><b>{bought.length === 1 ? `${bought[0]!.name} was bought` : `${bought.length} medicines were bought`}</b><small>Tap to add to your stock</small></span><Icon n="right" size={18} />
        </button>
      )}

        <section className="block">
          <div className="title"><h2>Today's doses</h2><div className="row">{undo && <button className="text" onClick={() => { commit(markDoses(getData(), last)).catch(() => {}); setLast([]); }}>Undo</button>}<button className="chip line" onClick={() => setExtra(true)}>+ Log a dose</button></div></div>
          {list.length > 0 && <ol className="card doses">
            {list.map((x) => {
              const now = left.includes(x), isDue = x.time <= time;
              return (
                <li key={x.id}>
                  <button className={`dose ${x.state} ${now ? 'now' : ''} ${last.some((l) => l.id === x.id) ? 'just' : ''}`} onClick={() => setPick(x.id)}>
                    <span className="node">{x.state === 'taken' ? <Icon n="tick" size={19} /> : x.state === 'missed' ? <Icon n="cross" size={16} /> : null}</span>
                    <span className="grow"><b>{x.name}</b><small>{doseText(x)}</small></span>
                    <span className="end"><b>{x.time}</b><small>{x.asNeeded ? 'As needed' : x.extra ? 'Extra' : x.state === 'taken' ? 'Taken' : x.state === 'missed' ? 'Missed' : isDue ? 'Due now' : now ? 'Next' : 'Later'}</small></span>
                  </button>
                </li>
              );
            })}
          </ol>}
        </section>

      {link && (link.problem || backupLate(link)) && (
        <button className="card notice" onClick={onLink}>
          <span className="badge due"><Icon n="settings" /></span>
          <span className="grow"><b>{link.problem === 'push' ? 'Reminders have stopped' : link.problem ? "Your home server isn't connected" : 'No backup for two weeks'}</b><small>Tap to fix it</small></span><Icon n="right" size={18} />
        </button>
      )}

      {chosen && (
        <Sheet title={chosen.name} onClose={() => setPick(null)}>
          <p className="lead">{chosen.asNeeded ? 'As needed: ' : chosen.extra && 'Extra dose: '}{doseText(chosen)} at {chosen.time}{noteOf(chosen) && <><br />{noteOf(chosen)}</>}</p>
          {chosen.extra ? <button className="soft warn" onClick={() => { commit(removeExtra(getData(), chosen.id)).catch(() => {}); setPick(null); }}>Remove this dose</button> : <>
          <button className="main" disabled={chosen.state === 'taken'} onClick={() => { act(chosen, 'taken'); setPick(null); }}><Icon n="tick" size={20} />Taken</button>
          <button className="soft" disabled={chosen.state === 'missed'} onClick={() => { act(chosen, 'missed'); setPick(null); }}>Missed</button>
          {chosen.state !== 'unmarked' && <button className="text wide" onClick={() => { act(chosen, 'unmarked'); setPick(null); }}>Clear this mark</button>}</>}
        </Sheet>
      )}

      {shop && <BoughtSheet d={d} onClose={() => setShop(false)} toast={toast} />}
      {extra && <LogSheet d={d} today={today} time={time} onClose={() => setExtra(false)} toast={toast} />}

      {late && <LateSheet list={earlier} onClose={() => setLate(false)} toast={toast} />}
    </main>
  );
}

/** Doses from earlier days that were never marked. One by one, or all at once. */
function LateSheet({ list, onClose, toast }: { list: Dose[]; onClose: () => void; toast: (t: string, undo?: () => void) => void }) {
  const [last, setLast] = useState<Dose | null>(null), at = useRef(-1e9);
  const one = (x: Dose, to: Dose['state']) => {
    if (performance.now() - at.current < 350) return; // the next row slides up under her finger
    at.current = performance.now();
    mark(x.id, to); setLast(x);
  };
  const all = (to: Dose['state']) => {
    const ids = list.map((x) => x.id), set = (state: Dose['state']) => commit(markDoses(getData(), ids.map((id) => ({ id, state })))).catch(() => {});
    set(to);
    toast(`${count(ids.length, 'dose')} marked ${to}`, () => set('unmarked'));
    onClose();
  };
  const days = [...new Set(list.map((x) => x.date))];
  return (
    <Sheet title="Earlier doses" onClose={onClose}>
      {!list.length && <p className="lead">All earlier doses are marked.</p>}
      {list.length > 1 && <div className="row"><button className="main" onClick={() => all('taken')}><Icon n="tick" size={20} />{list.length === 2 ? 'Both taken' : `All ${list.length} taken`}</button><button className="soft side" onClick={() => all('missed')}>{list.length === 2 ? 'Both missed' : 'All missed'}</button></div>}
      {last && <div className="title"><span className="sub">{last.name} marked</span><button className="text" onClick={() => { mark(last.id, 'unmarked'); setLast(null); }}>Undo</button></div>}
      {days.slice(0, 30).map((day) => (
        <section className="rows" key={day}><h3>{longDate(day)}</h3>
          {list.filter((x) => x.date === day).map((x) => (
            <div className="late" key={x.id}>
              <span className="grow"><b>{x.name}</b><small>{x.time}, {doseText(x)}</small></span>
              <button className="chip on" aria-label={`${x.name}, ${longDate(x.date)}, ${x.time}: taken`} onClick={() => one(x, 'taken')}>Taken</button>
              <button className="chip" aria-label={`${x.name}, ${longDate(x.date)}, ${x.time}: missed`} onClick={() => one(x, 'missed')}>Missed</button>
            </div>
          ))}
        </section>
      ))}
    </Sheet>
  );
}

const UNITS = ['tablet', 'capsule', 'ml', 'drop', 'puff'];

/** Logs a dose outside the schedule: an extra one from her inventory, or something taken as needed. */
function LogSheet({ d, today, time, onClose, toast }: { d: Data; today: string; time: string; onClose: () => void; toast: (t: string, undo?: () => void) => void }) {
  const meds = d.meds.filter((m) => !m.removed).sort((a, b) => a.name.localeCompare(b.name));
  const needed = [...(d.settings[0]!.oneOffs ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const [id, setId] = useState(meds.length || needed.length ? '' : 'new');
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('tablet');
  const [v, setV] = useState(id === 'new' ? '1' : '');
  const [date, setDate] = useState(today);
  const [at, setAt] = useState(time);
  const [forget, setForget] = useState(false);
  const typed = name.trim().toLowerCase(), isNew = id === 'new';
  // If she types something that's in her inventory, use that, so her stock stays right.
  const m = meds.find((x) => (isNew ? typed && x.name.toLowerCase() === typed : x.id === id));
  const o = m ? undefined : needed.find((x) => (isNew ? typed && x.name.toLowerCase() === typed : x.id === id));
  const label = o?.name ?? name.trim(), last = !m && label ? lastTaken(d, label) : undefined;
  const chosen = !!m || !!o || (isNew && !!typed), u = m?.unit ?? unit, n = num(v);
  const future = date > today || (date === today && at > time);
  const error = !chosen || !v.trim() ? '' : !(n > 0 && n <= 1e4) ? 'Check the amount.' : !u.trim() ? 'Add a unit, such as tablet.' : !date || !at ? 'Add the day and time.' : future ? "The time can't be in the future." : '';
  const pick = (x: string, amount: number, to: string) => { setId(x); setV(String(amount)); setUnit(to); setForget(false); };
  const saved = useRef(false);
  const save = () => {
    if (!chosen || !(n > 0) || error || saved.current) return;
    saved.current = true;
    const before = getData(), c = m ? addExtra(before, m.id, n, date, at, newId()) : addOneOff(before, label, n, u, date, at, newId()), dose = c.doses[0];
    commit(c).catch(() => {});
    if (dose) toast(m ? 'Extra dose added' : `${dose.name} logged`, () => {
      // Undoing a new name also takes it off the quick list.
      const wasNew = !m && !before.settings[0]!.oneOffs?.some((x) => x.id === dose.medId);
      commit({ ...removeExtra(getData(), dose.id), ...(wasNew ? forgetOneOff(getData(), dose.medId) : {}) }).catch(() => {});
    });
    onClose();
  };
  const ago = last && (last.date === today ? 'today' : last.date === addDays(today, -1) ? 'yesterday' : `on ${shortDate(last.date)}${last.date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${last.date.slice(0, 4)}`}`);
  return (
    <Sheet title="Log a dose" onClose={onClose} dirty={isNew && !!typed} action={<>{error && <p className="error" role="alert">{error}</p>}<button className="main" disabled={!chosen || !(n > 0) || !!error} onClick={save}><Icon n="tick" size={20} />Taken</button></>}>
      {meds.length > 0 && <fieldset className="rows"><legend>Extra dose of a medicine you have</legend><div className="chips">{meds.map((x) => <button key={x.id} className="chip" aria-pressed={x.id === id} onClick={() => pick(x.id, x.dose, x.unit)}>{x.name}</button>)}</div></fieldset>}
      <fieldset className="rows"><legend>As needed</legend>
        <div className="chips">{needed.map((x) => <button key={x.id} className="chip" aria-pressed={x.id === id} onClick={() => pick(x.id, x.dose, x.unit)}>{x.name}</button>)}<button className="chip line" aria-pressed={isNew} onClick={() => pick('new', 1, 'tablet')}>+ Something else</button></div>
        {isNew && <input aria-label="What did you take?" placeholder="What did you take?" maxLength={60} autoCapitalize="words" autoCorrect="off" value={name} onChange={(e) => setName(e.target.value)} />}
        {isNew && m && <small>{m.name} is in your inventory, so this comes off its stock.</small>}
        {last && <p className="last">Last taken <b>{ago} at {last.time}</b>, {doseText(last)}</p>}
      </fieldset>
      {chosen && <div className="rows">
        <Field label={m ? `Amount (${count(2, m.unit).slice(2)})` : 'Amount'} hint={!m ? undefined : n > m.stock ? `You only have ${count(m.stock, m.unit)} logged, so stock will go to 0.` : `You have ${count(m.stock, m.unit)} now.`}><input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} /></Field>
        {!m && <><div className="chips" role="group" aria-label="Unit">{UNITS.map((x) => <button key={x} className="chip" aria-pressed={unit === x} onClick={() => setUnit(x)}>{x}</button>)}</div>
          <input aria-label="Other unit" placeholder="Or type your own unit" maxLength={20} value={UNITS.includes(unit) ? '' : unit} onChange={(e) => setUnit(e.target.value.toLowerCase())} /></>}
      </div>}
      <div className="two"><Field label="Day"><input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} /></Field><Field label="Time"><input type="time" value={at} onChange={(e) => setAt(e.target.value)} /></Field></div>
      {o && !isNew && (forget ? <div className="confirm"><p>Take {o.name} off this list? Doses you've logged stay in your history.</p><div className="row"><button className="soft" onClick={() => setForget(false)}>Keep it</button><button className="soft warn" onClick={() => { commit(forgetOneOff(getData(), o.id)).catch(() => {}); setId(''); setV(''); setForget(false); }}>Remove</button></div></div>
        : <button className="text wide" onClick={() => setForget(true)}>Remove {o.name} from this list</button>)}
    </Sheet>
  );
}

function BoughtSheet({ d, onClose, toast }: { d: Data; onClose: () => void; toast: (t: string, undo?: () => void) => void }) {
  const bought = useBought(), [edits, setEdits] = useState<Record<string, string>>({});
  const settle = (b: (typeof bought)[number], n: number | null) => {
    settleBought(b, n).catch(() => {});
    if (n) toast(`${count(n, b.unit)} added to ${b.name}`, () => takeBack(b.medId, n));
    if (bought.length <= 1) onClose();
  };
  return (
    <Sheet title="Bought for you" onClose={onClose}>
      <p className="lead">Check the amount against what you were given, then add it to your stock.</p>
      {bought.map((b) => {
        const m = d.meds.find((x) => x.id === b.medId && !x.removed), v = edits[b.id] ?? String(b.n), n = num(v), ok = n > 0 && n <= 1e5;
        return (
          <section className="rows group" key={b.id}>
            <h3>{b.name}</h3>
            {m ? <>
              <Field label={`Amount (${count(2, m.unit).slice(2)})`} hint={ok ? `You'll have ${count(Math.round((m.stock + n) * 1000) / 1000, m.unit)}.` : 'Check the amount.'}><input inputMode="decimal" value={v} onChange={(e) => setEdits({ ...edits, [b.id]: e.target.value })} /></Field>
              <button className="main" disabled={!ok} onClick={() => settle(b, n)}><Icon n="plus" size={20} />Add to stock</button>
            </> : <p className="lead">This isn't in your inventory any more.</p>}
            <button className="text wide" onClick={() => settle(b, null)}>Clear without adding</button>
          </section>
        );
      })}
    </Sheet>
  );
}
