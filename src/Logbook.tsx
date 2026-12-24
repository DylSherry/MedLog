import { useState } from 'react';
import { type Data, addDays, range, weekStart, weekday } from './logic';
import { commit } from './store';
import { DAY, Strip, longDate } from './ui';

export function Logbook({ d, today }: { d: Data; today: string }) {
  const [sel, setSel] = useState(today);
  const text = (x: string) => d.entries.find((e) => e.date === x)?.text ?? '';
  const has = (x: string) => !!text(x).trim();
  const write = (v: string) => { commit(v ? { entries: [{ date: sel, text: v }] } : { dropEntries: [sel] }).catch(() => {}); };
  const first = weekStart(sel);
  const others = range(first, addDays(first, 6)).filter((x) => x !== sel && has(x)).reverse();
  return (
    <main>
      <Strip title="Logbook" today={today} started={d.settings[0]!.started} sel={sel} onSel={setSel} mark={(x) => ({ done: has(x) ? 1 : 0, of: 1 })} />
      <section className="block">
        <div className="title"><h2><label htmlFor="entry">{sel === today ? 'Today' : longDate(sel)}</label></h2><span className="sub">{has(sel) ? 'Saved' : 'No entry yet'}</span></div>
        <textarea id="entry" className="card" value={text(sel)} onChange={(e) => write(e.target.value)} placeholder="Write about your day" />
      </section>
      {others.length > 0 && (
        <section className="block">
          <div className="title"><h2>Other entries this week</h2></div>
          <div className="card list">
            {others.map((x) => (
              <button key={x} className="entry" onClick={() => { setSel(x); window.scrollTo({ top: 0 }); }}>
                <span className="date"><b>{+x.slice(8)}</b>{DAY[weekday(x)]}</span><span className="clip">{text(x)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
