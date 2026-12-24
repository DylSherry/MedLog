import { useRef, useState } from 'react';
import { type Data, type Dose, byTime, checkInCount, dosesOn, fromMl, isLow, markDose, refillBy, waterOn } from './logic';
import { commit, getData } from './store';
import { Icon, Sheet, count, doseText, longDate, shortDate } from './ui';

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

export function Home({ d, today, time, go, onSettings, onAddMed }: { d: Data; today: string; time: string; go: Go; onSettings: () => void; onAddMed: () => void }) {
  const [last, setLast] = useState<{ id: string; from: Dose['state'] } | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [late, setLate] = useState(false);
  const s = d.settings[0]!, meds = d.meds.filter((m) => !m.removed);
  const doses = dosesOn(d, today), next = doses.find((x) => x.state === 'unmarked');
  const taken = doses.filter((x) => x.state === 'taken').length, missed = doses.filter((x) => x.state === 'missed').length;
  const earlier = d.doses.filter((x) => x.state === 'unmarked' && x.date < today).sort(byTime).reverse();
  const c = checkInCount(d, today), ml = waterOn(d, today), low = meds.filter(isLow);
  const hour = +time.slice(0, 2), chosen = doses.find((x) => x.id === pick);
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const unit = s.waterUnit === 'fl oz' ? 'oz' : s.waterUnit;

  const act = (x: Dose, to: Dose['state']) => { if (x.state !== to) { setLast({ id: x.id, from: x.state }); mark(x.id, to); } };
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
  const undo = last && doses.some((x) => x.id === last.id) ? last : null;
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
        {next ? (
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

      {doses.length > 0 && (
        <section className="block">
          <div className="title"><h2>Today's doses</h2>{undo && <button className="text" onClick={() => { mark(undo.id, undo.from); setLast(null); }}>Undo</button>}</div>
          <ol className="card doses">
            {doses.map((x) => {
              const now = x === next, isDue = x.time <= time;
              return (
                <li key={x.id}>
                  <button className={`dose ${x.state} ${now ? 'now' : ''}`} onClick={() => setPick(x.id)}>
                    <span className="node">{x.state === 'taken' ? <Icon n="tick" size={19} /> : x.state === 'missed' ? <Icon n="cross" size={16} /> : null}</span>
                    <span className="grow"><b>{x.name}</b><small>{doseText(x)}</small></span>
                    <span className="end"><b>{x.time}</b><small>{x.state === 'taken' ? 'Taken' : x.state === 'missed' ? 'Missed' : isDue ? 'Due now' : now ? 'Next' : 'Later'}</small></span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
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
          <p className="lead">{doseText(chosen)} at {chosen.time}</p>
          <button className="main" disabled={chosen.state === 'taken'} onClick={() => { act(chosen, 'taken'); setPick(null); }}><Icon n="tick" size={20} />Taken</button>
          <button className="soft" disabled={chosen.state === 'missed'} onClick={() => { act(chosen, 'missed'); setPick(null); }}>Missed</button>
          {chosen.state !== 'unmarked' && <button className="text wide" onClick={() => { act(chosen, 'unmarked'); setPick(null); }}>Clear this mark</button>}
        </Sheet>
      )}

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
