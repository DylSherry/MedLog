import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { type WaterUnit, fromMl, showMl } from './logic';
import { Icon } from './ui';

const BARS = 32, POUR = 650; // ms for the number and the bars to catch up
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Counts from the old value to the new one, and always ends on exactly the new one. */
function useCount(to: number) {
  const [now, set] = useState(to), at = useRef(to);
  useEffect(() => {
    const from = at.current;
    if (from === to) return;
    const show = (n: number) => { at.current = n; set(n); };
    if (calm()) { show(to); return; }
    const t0 = performance.now();
    let f = requestAnimationFrame(function step() {
      const p = Math.min(1, (performance.now() - t0) / POUR);
      show(p === 1 ? to : from + (to - from) * (1 - (1 - p) ** 3));
      if (p < 1) f = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(f);
  }, [to]);
  return now;
}

/** The day's water. Give it a key per day, so changing day shows that day's total without animating. */
export function WaterMeter({ ml, goal, u, onGoal }: { ml: number; goal: number | null; u: WaterUnit; onGoal: () => void }) {
  const lit = (n: number) => (goal ? Math.min(BARS, Math.round((n / goal) * BARS)) : 0);
  const [seen, setSeen] = useState({ ml, was: ml });
  if (seen.ml !== ml) setSeen({ ml, was: seen.ml });
  const was = seen.ml === ml ? seen.was : seen.ml;
  const from = lit(was), to = lit(ml), n = Math.abs(to - from), gap = n ? Math.min(32, POUR / n) : 0;
  const won = !!goal && was < goal && ml >= goal;
  const count = useCount(ml);
  return (
    <>
      <div className="amount">
        <span className="big">{fromMl(count, u)} <small>{goal ? `of ${fromMl(goal, u)} ${u}` : u}</small></span>
        {goal ? <span className={`sub togo ${ml >= goal ? 'met' : ''} ${won ? 'won' : ''}`} style={{ '--wait': `${n * gap}ms` } as CSSProperties}>{ml >= goal ? <><Icon n="tick" size={18} />Goal reached</> : `${showMl(goal - ml, u)} to go`}</span>
          : <button className="chip" onClick={onGoal}>Set a goal</button>}
      </div>
      {goal && (
        <div className={`ticks ${won ? 'won' : ''}`} aria-hidden="true" style={{ '--wait': `${n * gap}ms` } as CSSProperties}>
          {Array.from({ length: BARS }, (_, i) => {
            const on = i < to, fresh = on && i >= from, gone = !on && i < from;
            // New bars charge up from the left; removed ones drain from the right.
            return <i key={i} className={`${on ? 'on' : ''} ${fresh ? 'fresh' : ''}`} style={{ '--d': `${fresh ? (i - from) * gap : gone ? ((from - 1 - i) * gap) / 2 : 0}ms`, '--w': `${i * 16}ms` } as CSSProperties} />;
          })}
        </div>
      )}
    </>
  );
}
