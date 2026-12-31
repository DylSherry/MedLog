import { useRef, useState } from 'react';
import { type Data } from './logic';
import { commit } from './store';
import { Icon, Strip, count, longDate, month } from './ui';

const PAGE = 20;

export function Logbook({ d, today, toast }: { d: Data; today: string; toast: (t: string, undo?: () => void) => void }) {
  const [sel, setSel] = useState(today), [find, setFind] = useState(''), [more, setMore] = useState(PAGE);
  const text = (x: string) => d.entries.find((e) => e.date === x)?.text ?? '';
  const has = (x: string) => !!text(x).trim();
  // The fullest version since she opened this day, so clearing it by accident can be undone.
  const kept = useRef({ day: today, text: text(today) });
  if (kept.current.day !== sel) kept.current = { day: sel, text: text(sel) };
  const put = (day: string, v: string) => { commit(v ? { entries: [{ date: day, text: v }] } : { dropEntries: [day] }).catch(() => {}); };
  const write = (v: string) => {
    const day = sel, was = text(day), k = kept.current;
    if (was.length > k.text.length) k.text = was;
    put(day, v);
    if (!v.trim() && was.trim() && k.text.trim()) { const old = k.text; toast('Entry cleared', () => put(day, old)); }
    if (v.length > k.text.length) k.text = v;
    if (!v) k.text = '';
  };
  const q = find.trim().toLowerCase();
  const list = d.entries.filter((e) => e.text.trim() && (q ? e.text.toLowerCase().includes(q) : e.date !== sel)).sort((a, b) => b.date.localeCompare(a.date));
  // Shows the part that matches, not just the beginning.
  const clip = (t: string) => { const i = q ? t.toLowerCase().indexOf(q) : 0; return i > 50 ? `…${t.slice(t.indexOf(' ', i - 40) + 1)}` : t; };
  const any = d.entries.some((e) => e.text.trim() && e.date !== sel);
  return (
    <main>
      <Strip title="Logbook" gentle today={today} started={d.settings[0]!.started} sel={sel} onSel={setSel} mark={(x) => ({ done: has(x) ? 1 : 0, of: 1 })} />
      <section className="block">
        <div className="title"><h2><label htmlFor="entry">{sel === today ? 'Today' : longDate(sel)}</label></h2><span className="sub">{has(sel) ? 'Saved' : 'No entry yet'}</span></div>
        <div className="paper card" data-text={text(sel)}><textarea id="entry" value={text(sel)} onChange={(e) => write(e.target.value)} placeholder="Write about your day" /></div>
      </section>
      {(any || q) && (
        <section className="block">
          <div className="title"><h2>{q ? 'Found' : 'Other entries'}</h2>{q && <span className="sub" role="status">{count(list.length, 'entry').replace('entrys', 'entries')}</span>}</div>
          <label className="search"><Icon n="search" size={20} /><input type="search" aria-label="Search your entries" placeholder="Search your entries" value={find} onChange={(e) => { setFind(e.target.value); setMore(PAGE); }} /></label>
          {q && !list.length && <p className="lead">Nothing found for "{find.trim()}".</p>}
          {[...new Set(list.slice(0, more).map((e) => e.date.slice(0, 7)))].map((m) => (
            <div key={m} className="rows"><h3 className="quiet">{month(`${m}-01`)} {m.slice(0, 4)}</h3>
              <div className="card list">
                {list.slice(0, more).filter((e) => e.date.startsWith(m)).map((e) => (
                  <button key={e.date} className="entry" aria-label={`${longDate(e.date)}: ${e.text.slice(0, 80)}`} onClick={() => { setSel(e.date); window.scrollTo({ top: 0 }); }}>
                    <span className="date"><b>{+e.date.slice(8)}</b>{longDate(e.date).slice(0, 3)}</span><span className="clip">{clip(e.text)}</span>
                  </button>
                ))}
              </div></div>
          ))}
          {list.length > more && <button className="soft" onClick={() => setMore(more + PAGE)}>Show older entries</button>}
        </section>
      )}
    </main>
  );
}
