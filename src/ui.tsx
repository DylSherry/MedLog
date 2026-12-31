import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { calm } from './motion';
import { type Dose, addDays, range, weekStart, weekday } from './logic';

export const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const month = (d: string) => MONTHS[+d.slice(5, 7) - 1]!;
export const shortDate = (d: string) => `${+d.slice(8)} ${month(d).slice(0, 3)}`;
export const longDate = (d: string) => `${DAYS[weekday(d)]}, ${+d.slice(8)} ${month(d)}`;
export const count = (n: number, unit: string) =>
  `${n} ${n === 1 || /^(ml|mg|g|iu)$/i.test(unit) || /s$/.test(unit) ? unit : /(ch|sh|x)$/.test(unit) ? unit + 'es' : unit + 's'}`;
export const doseText = (d: Pick<Dose, 'units' | 'unit'>) => count(d.units, d.unit);
/** Accepts 1,2 as well as 1.2. */
export const num = (s: string) => { const n = parseFloat(s.replace(',', '.')); return isFinite(n) ? n : NaN; };
export const newId = () => crypto.randomUUID();

const P: Record<string, ReactNode> = {
  home: <path d="M11 2.5 3 9.2V18a1.5 1.5 0 0 0 1.5 1.5h4V14h5v5.5h4A1.5 1.5 0 0 0 19 18V9.2z" />,
  log: <><path d="M5 3h11a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6.500A1.500 1.500 0 0 1 5 17.500z" /><path className="inner" d="M9 7.500h4.500M9 11h4.500" /></>,
  track: <><circle cx="11" cy="11" r="8.300" /><path className="inner" d="M7.800 12.800c1.700 2.200 4.700 2.200 6.400 0M8.300 8.500v.6M13.700 8.500v.6" /></>,
  pill: <><rect x="2.500" y="7" width="17" height="8" rx="4" transform="rotate(-45 11 11)" /><path className="inner" d="m8.200 8.200 5.600 5.600" /></>,
  chart: <path strokeWidth="2.400" d="M5 18v-6M11 18V4M17 18V9" />,
  settings: <><path d="M4 7h7M16 7h2M4 15h2M11 15h7" /><circle cx="13.500" cy="7" r="2.300" /><circle cx="8.500" cy="15" r="2.300" /></>,
  left: <path strokeWidth="2" d="m13 5-6 6 6 6" />,
  right: <path strokeWidth="2" d="m9 5 6 6-6 6" />,
  tick: <path strokeWidth="2.800" d="m5 11.500 4 4 8-9" />,
  dash: <path strokeWidth="2.800" d="M6 11h10" />,
  cross: <path strokeWidth="2.300" d="m6 6 10 10M16 6 6 16" />,
  plus: <path strokeWidth="2.200" d="M11 5v12M5 11h12" />,
  share: <path strokeWidth="1.900" d="M11 13.500V3M7.500 6 11 2.500 14.500 6M7 9.500H5v9.500h12V9.500h-2" />,
  refresh: <path strokeWidth="1.900" d="M17.500 9A7 7 0 1 0 18 12.500M18 4.500V9h-4.500" />,
  bag: <path d="M5 8h12l1 10.500a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM8 10.500V6.500a3 3 0 0 1 6 0v4" />,
  search: <><circle cx="9.500" cy="9.500" r="5.500" /><path strokeWidth="2" d="m14 14 4 4" /></>,
  star: <path d="m11 3 2.500 5.100 5.600.8-4 4 .9 5.600-5-2.700-5 2.700.9-5.600-4-4 5.600-.8z" />,
  jar: <path d="M6 3h10v3.300H6zM7 6.500V8c-1.300.7-2 1.700-2 3.200V17a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-5.800c0-1.500-.7-2.500-2-3.200V6.500M5 12h12v4H5" />,
};
export const Icon = ({ n, size = 22, fill, className = '' }: { n: string; size?: number; fill?: boolean; className?: string }) => (
  <svg className={`icon ${fill ? 'solid' : ''} ${className}`} aria-hidden="true" width={size} height={size} viewBox="0 0 22 22">{P[n]}</svg>
);

const MOUTH = ['M9 16.500c2 5.500 10 5.500 12 0z', 'M9.500 17.500c2.200 4 8.800 4 11 0', 'M10 19h10', 'M10 20.500c2-2.500 8-2.500 10 0', 'M9.500 21.500c2-4.500 9-4.500 11 0'];
export const Face = ({ level, size = 30 }: { level: number; size?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="2.400" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10.500 10.500V12M19.500 10.500V12" /><path d={MOUTH[level]} />
  </svg>
);

/**
 * When something moves or closes under her finger, the second half of a double tap could land on
 * whatever is there now. This ignores taps for a moment.
 */
let ignoreUntil = 0;
export const settle = () => { ignoreUntil = performance.now() + 400; };
window.addEventListener('click', (e) => { if (performance.now() < ignoreUntil) { e.stopPropagation(); e.preventDefault(); } }, true);

/** Slides a picture of the closed sheet away. It's only a picture, so nothing in it can be tapped or read out. */
function slideAway(sheet: HTMLElement) {
  if (calm()) return;
  const ghost = document.createElement('div'), copy = sheet.cloneNode(true) as HTMLElement, top = sheet.querySelector('.sheet-body')?.scrollTop ?? 0;
  copy.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
  copy.querySelectorAll('[name]').forEach((x) => x.removeAttribute('name'));
  ghost.className = 'ghost';
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  const frame = document.createElement('div'); // the same class, so it looks exactly like the sheet did
  frame.className = 'sheet';
  frame.append(copy);
  ghost.append(frame);
  requestAnimationFrame(() => {
    if (document.querySelector('dialog[open]')) return; // one sheet led straight to another
    document.body.append(ghost);
    const b = copy.querySelector('.sheet-body');
    if (b) b.scrollTop = top;
    setTimeout(() => ghost.remove(), 260);
  });
}

/** Give it `dirty` when something has been typed or changed, and closing it any way but saving asks first. */
export function Sheet({ title, onClose, children, action, dirty }: { title: string; onClose: () => void; children: ReactNode; action?: ReactNode; dirty?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), [ask, setAsk] = useState(false);
  const close = () => { if (dirty) setAsk(true); else onClose(); };
  useLayoutEffect(() => { const s = ref.current!.firstElementChild as HTMLElement; return () => slideAway(s); }, []);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    document.documentElement.classList.add('locked');
    return () => { document.documentElement.classList.remove('locked'); settle(); };
  }, []);
  return (
    <dialog ref={ref} className="sheet" data-dirty={dirty || undefined} aria-labelledby="sheet-title" onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === ref.current) close(); }}>
      <div className="sheet-in">
        <header><h2 id="sheet-title" tabIndex={-1} autoFocus>{title}</h2><button className="round" aria-label="Close" onClick={close}><Icon n="cross" size={20} /></button></header>
        <div className="sheet-body">{children}</div>
        {ask && dirty ? <footer role="alertdialog" aria-label="Unsaved changes"><p><b>Discard your changes?</b></p><div className="row"><button className="soft" onClick={() => setAsk(false)}>Keep editing</button><button className="soft warn" onClick={onClose}>Discard</button></div></footer>
          : action && <footer>{action}</footer>}
      </div>
    </dialog>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T | undefined; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length},minmax(0,1fr))` }}>
      {options.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
);

export type Mark = { done: number; of: number };

/**
 * A row of days to swipe through, ending with this week's Saturday. Newest first in a right-to-left row,
 * so it opens on this week and older weeks can be added on the left without anything jumping.
 */
export function Strip({ title, today, started, sel, onSel, mark, gentle }: { gentle?: boolean; title: string; today: string; started: string; sel: string; onSel: (d: string) => void; mark: (d: string) => Mark }) {
  const last = addDays(weekStart(today), 6), row = useRef<HTMLDivElement>(null);
  const [weeks, setWeeks] = useState(8);
  const [mid, setMid] = useState(() => addDays(last, -3));
  const days = range(addDays(last, 1 - weeks * 7), last).reverse();
  const step = () => (row.current!.firstElementChild as HTMLElement).offsetWidth;
  const onScroll = () => {
    const r = row.current!, from = Math.abs(r.scrollLeft), w = step();
    setMid(addDays(last, -Math.round(from / w) - 3));
    if (r.scrollWidth - r.clientWidth - from < w * 14) setWeeks((n) => n + 8);
  };
  const toToday = () => {
    onSel(today);
    row.current!.scrollTo({ left: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  // Keep the chosen day in view when it's picked from somewhere else, such as the list of entries.
  useEffect(() => {
    const r = row.current!, el = r.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!el) return;
    const a = el.getBoundingClientRect(), b = r.getBoundingClientRect();
    if (a.left < b.left || a.right > b.right) r.scrollLeft += a.left + a.width / 2 - (b.left + b.width / 2);
  }, [sel]);
  const away = sel !== today || mid < addDays(last, -6);
  return (
    <>
      <header className="head">
        <div><h1>{title}</h1><span className="sub">{month(mid)} {mid.slice(0, 4)}</span></div>
        {away && <button className="pill-btn" onClick={toToday}>Today</button>}
      </header>
      <section className="strip" ref={row} aria-label="Days, newest first" onScroll={onScroll}>
        {days.map((d) => {
          const m = mark(d), future = d > today, done = !future && m.of > 0 && m.done >= m.of;
          const missed = !gentle && !future && !m.done && d < today && d >= started;
          const say = future ? 'not yet' : done ? 'done' : missed ? 'missed' : m.done ? 'started' : 'empty';
          return (
            <button key={d} disabled={future} aria-pressed={d === sel} aria-label={`${longDate(d)}, ${say}`} onClick={() => onSel(d)}>
              <span>{DAY[weekday(d)]}</span><b>{+d.slice(8)}</b>
              <i className={done ? 'done' : missed ? 'missed' : ''}>
                {done ? <Icon n="tick" size={18} /> : missed ? <Icon n="dash" size={18} /> : (
                  <svg width="30" height="30" viewBox="0 0 30 30"><circle cx="15" cy="15" r="13" /><circle className="arc" cx="15" cy="15" r="13" style={{ strokeDasharray: `${m.of && !future ? (m.done / m.of) * 81.7 : 0} 81.7`, opacity: m.done && !future ? 1 : 0 }} /></svg>
                )}
              </i>
            </button>
          );
        })}
      </section>
    </>
  );
}

/** The current date and minute, kept fresh while the app is open and when she comes back to it. */
export function useNow() {
  const [now, set] = useState(() => new Date());
  useEffect(() => {
    const f = () => set(new Date());
    const t = setInterval(f, 20000);
    document.addEventListener('visibilitychange', f);
    window.addEventListener('focus', f);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); window.removeEventListener('focus', f); };
  }, []);
  return now;
}
