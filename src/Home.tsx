import { useEffect, useRef, useState } from 'react';
import { type Data, type Dose, addExtra, byTime, checkInCount, dosesOn, fromMl, isLow, markDose, markDoses, refillBy, removeExtra, waterOn } from './logic';
import { backupLate, useLink } from './link';
import { commit, getData } from './store';
import { Field, Icon, Sheet, count, doseText, longDate, newId, num, settle, shortDate } from './ui';

type Go = (tab: 'track' | 'pill') => void;
const mark = (id: string, s: Dose['state']) => commit(markDose(getData(), id, s)).catch(() => {});

function Ring({ value, of, label, f, color, onClick }: { value: string; of: string; label: string; f: number; color: string; onClick?: () => void }) {
  const p = Math.max(0, Math.min(1, f));
  return (
    <button className="ring" onClick={onClick} aria-label={`${label}: ${value} ${of}`}>
      <span className="dial">
        <svg aria-hidden="true" viewBox="0 0 108 108"><circle cx="54" cy="54" r="43" /><circle cx="54" cy="54" r="43" style={{ stroke: color, strokeDasharray: `${p * 270.2} 270.2`, opacity: p ? 1 : 0 }} /></svg>
        <span className="hub"><b>{value}</b><small>{of}</small></span>
      </span>
      {label}
    </button>
  );
}

export function Home({ d, today, time, go, toast, onSettings, onLink, onAddMed }: { d: Data; today: string; time: string; go: Go; toast: (t: string, undo?: () => void) => void; onSettings: () => void; onLink: () => void; onAddMed: () => void }) {
  const link = useLink();
  const [last, setLast] = useState<{ id: string; state: Dose['state'] }[]>([]);
  const [pick, setPick] = useState<string | null>(null);
  const [late, setLate] = useState(false);
  const [extra, setExtra] = useState(false);
  const [open, setOpen] = useState(false);
  const s = d.settings[0]!, meds = d.meds.filter((m) => !m.removed);
  const list = dosesOn(d, today), doses = list.filter((x) => !x.extra), next = doses.find((x) => x.state === 'unmarked');
  // Everything at the same time as the next dose. Marked ones stay in the card, so rows never move under her finger.
  const group = next ? doses.filter((x) => x.time === next.time) : [], left = group.filter((x) => x.state === 'unmarked');
  const taken = doses.filter((x) => x.state === 'taken').length, missed = doses.filter((x) => x.state === 'missed').length;
  const earlier = d.doses.filter((x) => x.state === 'unmarked' && x.date < today).sort(byTime).reverse();
  const c = checkInCount(d, today), ml = waterOn(d, today), low = meds.filter(isLow);
  const hour = +time.slice(0, 2), chosen = list.find((x) => x.id === pick);
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const unit = s.waterUnit === 'fl oz' ? 'oz' : s.waterUnit;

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
  const tapLate = (x: Dose, to: Dose['state']) => once(350, () => mark(x.id, to));
  const heroKey = group.length > 1 ? next!.time : next?.id ?? '', shownKey = useRef(heroKey);
  useEffect(() => { if (shownKey.current !== heroKey) { shownKey.current = heroKey; lastTap.current = performance.now(); setOpen(false); settle(); } }, [heroKey]);
  const tapRow = (x: Dose, to: Dose['state']) => { if (performance.now() - lastTap.current >= 800) act(x, x.state === to ? 'unmarked' : to); };
  const takeAll = () => once(800, () => {
    setLast(left.map((x) => ({ id: x.id, state: 'unmarked' })));
    commit(markDoses(getData(), left.map((x) => ({ id: x.id, state: 'taken' })))).catch(() => {});
  });
  const undo = last.length > 0 && last.every((l) => doses.some((x) => x.id === l.id));
  const due = next && next.time <= time;


  return (
    <main>
      <header className="head">
        <div><span className="sub">{longDate(today)}</span><h1>{hello}{s.name && `, ${s.name}`}</h1></div>
        <button className="round" aria-label="Settings" onClick={onSettings}><Icon n="settings" /></button>
      </header>

      <section className="rings" aria-label="Today at a glance">
        <Ring label="Doses taken" value={String(taken)} of={`of ${doses.length}`} f={doses.length ? taken / doses.length : 0} color="var(--med)" />
        <Ring label="Water" value={String(fromMl(ml, s.waterUnit))} of={s.goal ? `of ${fromMl(s.goal, s.waterUnit)} ${unit}` : unit} f={s.goal ? ml / s.goal : 0} color="var(--water)" onClick={() => go('track')} />
        <Ring label="Check-in" value={String(c.done)} of={`of ${c.of}`} f={c.of ? c.done / c.of : 0} color="var(--mood)" onClick={() => go('track')} />
      </section>

      <section className="hero" aria-live="polite">
        <div className="capsule" aria-hidden="true" />
        {next && group.length > 1 ? (
          <div key={heroKey} className="hero-in">
            <div>
              <span className={`tag ${due ? 'due' : ''}`}>{due ? 'Due now' : 'Next up'}, {next.time}</span>
              <button className="fold" aria-expanded={open} aria-controls="group" onClick={() => setOpen(!open)}>
                <span className="grow"><b>{group.length} medications</b>{!open && <span className="names">{group.map((x) => x.name).join(', ')}</span>}</span>
                <span className="fold-icon"><Icon n="right" size={20} /></span>
              </button>
              {open && <ul id="group" className="group-list">{group.map((x) => (
                <li key={x.id} className={x.state}>
                  <span className="grow"><b>{x.name}</b><small>{doseText(x)}</small></span>
                  <button aria-label={`${x.name}: taken`} aria-pressed={x.state === 'taken'} onClick={() => tapRow(x, 'taken')}><Icon n="tick" size={20} /></button>
                  <button aria-label={`${x.name}: missed`} aria-pressed={x.state === 'missed'} onClick={() => tapRow(x, 'missed')}><Icon n="cross" size={18} /></button>
                </li>))}</ul>}
            </div>
            <button className="take" onClick={takeAll}><Icon n="tick" size={20} />{left.length === group.length ? `All ${group.length} taken` : left.length === 1 ? 'Last one taken' : `Other ${left.length} taken`}</button>
          </div>
        ) : next ? (
          <div key={next.id} className="hero-in">
            <div>
              <span className={`tag ${due ? 'due' : ''}`}>{due ? 'Due now' : 'Next up'}, {next.time}</span>
              <h2>{next.name}</h2><p>Take {doseText(next)}</p>
            </div>
            <div className="row">
              <button className="take" onClick={() => tap(next, 'taken')}><Icon n="tick" size={20} />Taken</button>
              <button className="miss" onClick={() => tap(next, 'missed')}>Missed</button>
            </div>
          </div>
        ) : !meds.length ? (
          <div className="hero-in">
            <div><h2>Add your first medication</h2><p>Your doses for the day will show up here.</p></div>
            <div className="row"><button className="take" onClick={onAddMed}><Icon n="plus" size={20} />Add medication</button></div>
          </div>
        ) : (
          <div className="hero-in end">
            <h2>{doses.length ? "That's today's doses" : 'No doses today'}</h2>
            {doses.length > 0 && <p>{missed ? `${taken} taken, ${missed} missed` : `All ${taken} taken`}</p>}
          </div>
        )}
      </section>

      {(list.length > 0 || meds.length > 0) && (
        <section className="block">
          <div className="title"><h2>Today's doses</h2><div className="row">{undo && <button className="text" onClick={() => { commit(markDoses(getData(), last)).catch(() => {}); setLast([]); }}>Undo</button>}{meds.length > 0 && <button className="chip line" onClick={() => setExtra(true)}>+ Extra dose</button>}</div></div>
          {list.length > 0 && <ol className="card doses">
            {list.map((x) => {
              const now = left.includes(x), isDue = x.time <= time;
              return (
                <li key={x.id}>
                  <button className={`dose ${x.state} ${now ? 'now' : ''}`} onClick={() => setPick(x.id)}>
                    <span className="node">{x.state === 'taken' ? <Icon n="tick" size={19} /> : x.state === 'missed' ? <Icon n="cross" size={16} /> : null}</span>
                    <span className="grow"><b>{x.name}</b><small>{doseText(x)}</small></span>
                    <span className="end"><b>{x.time}</b><small>{x.extra ? 'Extra' : x.state === 'taken' ? 'Taken' : x.state === 'missed' ? 'Missed' : isDue ? 'Due now' : now ? 'Next' : 'Later'}</small></span>
                  </button>
                </li>
              );
            })}
          </ol>}
        </section>
      )}

      {link && (link.problem || backupLate(link)) && (
        <button className="card notice" onClick={onLink}>
          <span className="badge due"><Icon n="settings" /></span>
          <span className="grow"><b>{link.problem === 'push' ? 'Reminders have stopped' : link.problem ? "The Pi isn't connected" : 'No backup for two weeks'}</b><small>Tap to fix it</small></span><Icon n="right" size={18} />
        </button>
      )}

      {earlier.length > 0 && (
        <button className="card notice" onClick={() => setLate(true)}>
          <span className="badge due"><Icon n="pill" /></span>
          <span className="grow"><b>{count(earlier.length, 'earlier dose')} not marked</b><small>Mark them taken or missed</small></span><Icon n="right" size={18} />
        </button>
      )}

      {low.map((m) => {
        const by = refillBy(d, m, today);
        return (
          <button key={m.id} className="card notice" onClick={() => go('pill')}>
            <span className="badge"><Icon n="jar" /></span>
            <span className="grow"><b>{m.name} is running low</b><small>{count(m.stock, m.unit)} left.{by && (by <= today ? ' Refill now' : ` Refill by ${shortDate(by)}`)}</small></span><Icon n="right" size={18} />
          </button>
        );
      })}

      {chosen && (
        <Sheet title={chosen.name} onClose={() => setPick(null)}>
          <p className="lead">{chosen.extra && 'Extra dose: '}{doseText(chosen)} at {chosen.time}</p>
          {chosen.extra ? <button className="soft warn" onClick={() => { commit(removeExtra(getData(), chosen.id)).catch(() => {}); setPick(null); }}>Remove this extra dose</button> : <>
          <button className="main" disabled={chosen.state === 'taken'} onClick={() => { act(chosen, 'taken'); setPick(null); }}><Icon n="tick" size={20} />Taken</button>
          <button className="soft" disabled={chosen.state === 'missed'} onClick={() => { act(chosen, 'missed'); setPick(null); }}>Missed</button>
          {chosen.state !== 'unmarked' && <button className="text wide" onClick={() => { act(chosen, 'unmarked'); setPick(null); }}>Clear this mark</button>}</>}
        </Sheet>
      )}

      {extra && <ExtraSheet d={d} today={today} time={time} onClose={() => setExtra(false)} toast={toast} />}

      {late && (
        <Sheet title="Earlier doses" onClose={() => setLate(false)}>
          {!earlier.length && <p className="lead">All earlier doses are marked.</p>}
          {earlier.slice(0, 60).map((x) => (
            <div className="late" key={x.id}>
              <span className="grow"><b>{x.name}</b><small>{longDate(x.date)}, {x.time}</small></span>
              <button className="chip on" aria-label={`${x.name}, ${longDate(x.date)}: taken`} onClick={() => tapLate(x, 'taken')}>Taken</button>
              <button className="chip" aria-label={`${x.name}, ${longDate(x.date)}: missed`} onClick={() => tapLate(x, 'missed')}>Missed</button>
            </div>
          ))}
        </Sheet>
      )}
    </main>
  );
}

function ExtraSheet({ d, today, time, onClose, toast }: { d: Data; today: string; time: string; onClose: () => void; toast: (t: string, undo?: () => void) => void }) {
  const meds = d.meds.filter((m) => !m.removed).sort((a, b) => a.name.localeCompare(b.name));
  const [id, setId] = useState(meds.length === 1 ? meds[0]!.id : '');
  const [v, setV] = useState(meds.length === 1 ? String(meds[0]!.dose) : '');
  const [date, setDate] = useState(today);
  const [at, setAt] = useState(time);
  const m = meds.find((x) => x.id === id), n = num(v);
  const future = date > today || (date === today && at > time);
  const error = !m || !v.trim() ? '' : !(n > 0 && n <= 1e4) ? 'Check the amount.' : !date || !at ? 'Add the day and time.' : future ? "The time can't be in the future." : '';
  const saved = useRef(false);
  const save = () => {
    if (!m || !(n > 0) || error || saved.current) return;
    saved.current = true;
    const c = addExtra(getData(), m.id, n, date, at, newId()), dose = c.doses[0];
    commit(c).catch(() => {});
    if (dose) toast('Extra dose added', () => { commit(removeExtra(getData(), dose.id)).catch(() => {}); });
    onClose();
  };
  return (
    <Sheet title="Add an extra dose" onClose={onClose} action={<>{error && <p className="error" role="alert">{error}</p>}<button className="main" disabled={!m || !(n > 0) || !!error} onClick={save}><Icon n="tick" size={20} />Taken</button></>}>
      <p className="lead">For a dose you took outside your usual schedule. It comes off your stock.</p>
      <fieldset className="rows"><legend>Medication</legend><div className="chips">{meds.map((x) => <button key={x.id} className="chip" aria-pressed={x.id === id} onClick={() => { setId(x.id); setV(String(x.dose)); }}>{x.name}</button>)}</div></fieldset>
      {m && <Field label={`Amount (${count(2, m.unit).slice(2)})`} hint={n > m.stock ? `You only have ${count(m.stock, m.unit)} logged, so stock will go to 0.` : `You have ${count(m.stock, m.unit)} now.`}><input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} /></Field>}
      <div className="two"><Field label="Day"><input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} /></Field><Field label="Time"><input type="time" value={at} onChange={(e) => setAt(e.target.value)} /></Field></div>
    </Sheet>
  );
}
