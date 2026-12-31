import { type CSSProperties, useRef, useState } from 'react';
import { type Data, type Option, type Prompt, type Settings, answer, checkInCount, fromMl, promptsOn, rate, rates, showMl, toMl, waterOn } from './logic';
import { commit, getData } from './store';
import { useJust } from './motion';
import { WaterMeter } from './WaterMeter';
import { Face, Field, Icon, Seg, Sheet, Strip, longDate, newId, num, settle } from './ui';

export const shown = (p: Prompt) => p.options.filter((o) => !o.hidden);
export const hasFaces = (p: Prompt) => !!p.faces && shown(p).length === 5;
const save = (c: Parameters<typeof commit>[0]) => { commit(c).catch(() => {}); };

export function Trackers({ d, today, toast }: { d: Data; today: string; toast: (text: string, undo?: () => void) => void }) {
  const [sel, setSel] = useState(today);
  const [sheet, setSheet] = useState<'' | 'water' | 'prompts' | { add: string } | { rate: string; option: string }>('');
  const s = d.settings[0]!, u = s.waterUnit, ml = waterOn(d, sel), c = checkInCount(d, sel);
  const answers = d.checkins.find((x) => x.date === sel)?.answers ?? {};
  const main = s.bottles.find((b) => b.id === s.mainBottle) ?? s.bottles[0], rest = s.bottles.filter((b) => b !== main);
  const complete = useJust(c.of > 0 && c.done >= c.of, sel);
  const drink = (n: number) => {
    const day = sel;
    save({ water: [{ date: day, ml: waterOn(getData(), day) + n }] });
    toast(`Added ${showMl(n, u)}`, () => save({ water: [{ date: day, ml: Math.max(0, waterOn(getData(), day) - n) }] }));
  };
  const pick = (p: Prompt, o: Option) => { setTapped(p.id + sel); save({ checkins: [answer(getData(), sel, p, o.id)] }); };
  const [tapped, setTapped] = useState('');
  const levels = d.checkins.find((x) => x.date === sel)?.levels ?? {};
  // Tapping a symptom logs it and asks how strong it was. Once it's picked, a tap opens the same pop-up to change or remove it.
  const tap = (p: Prompt, o: Option, picked: boolean) => {
    if (!rates(p) || o.none) return pick(p, o);
    if (!picked) pick(p, o);
    settle(); // so a double tap doesn't also press something in the pop-up
    setSheet({ rate: p.id, option: o.id });
  };

  return (
    <main>
      <Strip title="Trackers" today={today} started={s.started} sel={sel} onSel={setSel} mark={(x) => checkInCount(d, x)} />
      <section className="block">
        <div className="title">
          <h2>{sel === today ? 'Today' : longDate(sel)}</h2>
          <span className={`tag ${complete ? 'won' : ''} ${c.done >= c.of ? 'ok' : c.done || sel === today ? '' : 'low'}`}>{c.done >= c.of ? <><Icon n="tick" size={15} />Complete</> : c.done || sel === today ? `${c.done} of ${c.of} answered` : 'No check-in'}</span>
        </div>

        <div className="card pad">
          <div className="title"><h3 className="quiet">Water</h3><button className="text quiet" onClick={() => setSheet('water')}>Edit</button></div>
          <WaterMeter key={`${sel} ${s.goal} ${u}`} ml={ml} goal={s.goal} u={u} onGoal={() => setSheet('water')} />
          {main && <button className="main" onClick={() => drink(main.ml)}><Icon n="plus" size={20} />{showMl(main.ml, u)}{main.name && <small>{main.name}</small>}</button>}
          {rest.length > 0 && <div className="bottles">{rest.map((b) => <button key={b.id} onClick={() => drink(b.ml)}><b>+ {showMl(b.ml, u)}</b>{b.name && <small>{b.name}</small>}</button>)}</div>}
        </div>

        <div className="card pad qs">
          <div className="title"><h3 className="quiet">Check-in</h3><button className="text quiet" onClick={() => setSheet('prompts')}>Edit</button></div>
          {promptsOn(d, sel).map((p) => {
            const a = answers[p.id] ?? [], list = p.options.filter((o) => !o.hidden || a.includes(o.id));
            return (
              <fieldset key={p.id} className={tapped === p.id + sel ? 'just' : ''}>
                <legend>{p.text}</legend>
                {hasFaces(p) && list.length === 5 ? (
                  <div className="faces">{list.map((o, i) => <button key={o.id} aria-pressed={a.includes(o.id)} onClick={() => pick(p, o)}><span><Face level={i} /></span>{o.label}</button>)}</div>
                ) : p.type === 'single' && list.length > 1 && list.length <= 4 && list.every((o) => o.label.length <= 9) ? (
                  <Seg label={p.text} value={a[0]} options={list.map((o) => [o.id, o.label])} onChange={(id) => pick(p, list.find((o) => o.id === id)!)} />
                ) : (
                  <div className="chips">
                    {list.map((o) => {
                      const on = a.includes(o.id), n = on && levels[p.id]?.[o.id];
                      return <button key={o.id} className="chip" aria-pressed={on} aria-label={n ? `${o.label}, ${n} of 5` : undefined} onClick={() => tap(p, o, on)}>{o.label}{n ? <i className="lvl">{n}</i> : null}</button>;
                    })}
                    {p.type === 'multi' && <button className="chip line" onClick={() => setSheet({ add: p.id })}>+ Add</button>}
                  </div>
                )}
              </fieldset>
            );
          })}
        </div>
      </section>
      {sheet === 'water' && <WaterSheet s={s} ml={ml} day={sel} label={sel === today ? "Today's total" : `Total for ${longDate(sel)}`} onClose={() => setSheet('')} />}
      {sheet === 'prompts' && <PromptSheet d={d} today={today} onClose={() => setSheet('')} />}
      {typeof sheet === 'object' && 'rate' in sheet && (() => {
        const p = d.prompts.find((p) => p.id === sheet.rate)!, o = p.options.find((o) => o.id === sheet.option)!;
        return <RateSheet label={o.label} level={levels[p.id]?.[o.id] ?? 0} onClose={() => setSheet('')} onRemove={() => { pick(p, o); setSheet(''); }}
          onRate={(n) => { const x = rate(getData(), sel, p.id, o.id, n); if (x) save({ checkins: [x] }); }} />;
      })()}
      {typeof sheet === 'object' && 'add' in sheet && <AddOption p={d.prompts.find((p) => p.id === sheet.add)!} onClose={() => setSheet('')} />}
    </main>
  );
}

function RateSheet({ label, level, onRate, onRemove, onClose }: { label: string; level: number; onRate: (n: number) => void; onRemove: () => void; onClose: () => void }) {
  const [v, setV] = useState(level), [done, setDone] = useState(false);
  // The number shows as picked for a moment, then the pop-up closes itself.
  const go = (n: number) => { if (done) return; setDone(true); setV(n); onRate(n); setTimeout(onClose, 220); };
  return (
    <Sheet title={label} onClose={onClose}>
      <div className="rate" role="group" aria-label="How strong, 1 to 5">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} aria-label={`${n} of 5`} aria-pressed={v === n} className={n <= v ? 'on' : ''} style={{ '--n': n } as CSSProperties} onClick={() => go(n)}>{n}</button>)}
        <small>Mild</small><small>Severe</small>
      </div>
      <div className="row"><button className="soft" onClick={() => go(0)}>No rating</button><button className="soft" onClick={() => { if (!done) onRemove(); }}>Remove</button></div>
    </Sheet>
  );
}

function AddOption({ p, onClose }: { p: Prompt; onClose: () => void }) {
  const [v, set] = useState('');
  const add = () => {
    const label = v.trim(), old = p.options.find((o) => o.label.toLowerCase() === label.toLowerCase());
    if (!label) return;
    save({ prompts: [{ ...p, options: old ? p.options.map((o) => (o === old ? { ...o, hidden: undefined } : o)) : [...p.options, { id: newId(), label }] }] });
    onClose();
  };
  return (
    <Sheet title="Add an option" dirty={!!v.trim()} onClose={onClose} action={<button className="main" disabled={!v.trim()} onClick={add}>Add</button>}>
      <Field label={p.text}><input value={v} maxLength={40} onChange={(e) => set(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} /></Field>
    </Sheet>
  );
}

function WaterSheet({ s, ml, day, label, onClose }: { s: Settings; ml: number; day: string; label: string; onClose: () => void }) {
  const [u, setU] = useState(s.waterUnit);
  const [goal, setGoal] = useState(s.goal ? String(fromMl(s.goal, u)) : '');
  const [total, setTotal] = useState(String(fromMl(ml, u)));
  const [main, setMain] = useState(s.mainBottle);
  const [rows, setRows] = useState(s.bottles.map((b) => ({ id: b.id, name: b.name, v: String(fromMl(b.ml, u)) })));
  const swap = (n: typeof u) => {
    const f = (v: string) => { const x = num(v); return isNaN(x) ? v : String(fromMl(toMl(x, u), n)); };
    setGoal(f(goal)); setTotal(f(total)); setRows(rows.map((r) => ({ ...r, v: f(r.v) }))); setU(n);
  };
  const g = goal.trim() ? toMl(num(goal), u) : null, t = total.trim() ? toMl(num(total), u) : 0;
  const bottles = rows.filter((r) => r.v.trim()).map((r) => ({ id: r.id, name: r.name.trim(), ml: toMl(num(r.v), u) }));
  const LIMIT = 20000; // 20 L: anything above is a typing slip, usually ml typed as L
  const wrong = (g !== null && !(g > 0 && g <= LIMIT)) || !(t >= 0 && t <= LIMIT) || bottles.some((b) => !(b.ml > 0 && b.ml <= LIMIT));
  const done = () => {
    // Only store numbers she changed, so rounding for display never alters her data.
    const same = (v: string, old: number | null) => old !== null && v === String(fromMl(old, u));
    save({
      settings: [{ ...s, waterUnit: u, goal: same(goal, s.goal) ? s.goal : g, mainBottle: bottles.some((b) => b.id === main) ? main : bottles[0]?.id ?? '',
        bottles: bottles.map((b) => { const o = s.bottles.find((x) => x.id === b.id), r = rows.find((x) => x.id === b.id)!; return o && same(r.v, o.ml) ? { ...b, ml: o.ml } : b; }) }],
      ...(same(total, ml) ? {} : { water: [{ date: day, ml: t }] }),
    });
    onClose();
  };
  const state = JSON.stringify([u, goal, total, main, rows]), first = useRef(state);
  return (
    <Sheet title="Water" dirty={state !== first.current} onClose={onClose} action={<>{wrong && <p className="error" role="alert">Check the amounts. Each must be more than 0 and at most {showMl(LIMIT, u)}.</p>}<button className="main" disabled={wrong} onClick={done}>Save</button></>}>
      <Seg label="Unit" value={u} options={[['ml', 'ml'], ['L', 'Litres'], ['fl oz', 'fl oz']]} onChange={swap} />
      <Field label={`Daily goal (${u})`}><input inputMode="decimal" value={goal} placeholder="No goal" onChange={(e) => setGoal(e.target.value)} /></Field>
      <fieldset className="rows">
        <legend>Bottles</legend><small>The starred one is the big button. Names are optional.</small>
        {rows.map((r, i) => {
          const set = (p: Partial<typeof r>) => setRows(rows.map((x) => (x === r ? { ...x, ...p } : x)));
          return (
            <div className="edit" key={r.id}>
              <button className={`star ${r.id === main ? 'on' : ''}`} aria-pressed={r.id === main} aria-label={`Make bottle ${i + 1} the main one`} onClick={() => setMain(r.id)}><Icon n="star" fill={r.id === main} /></button>
              <input className="size" inputMode="decimal" aria-label={`Bottle ${i + 1} size in ${u}`} value={r.v} onChange={(e) => set({ v: e.target.value })} /><span className="sub">{u}</span>
              <input aria-label={`Bottle ${i + 1} name`} placeholder="Name" maxLength={20} value={r.name} onChange={(e) => set({ name: e.target.value })} />
              <button className="round flat" aria-label={`Remove bottle ${i + 1}`} onClick={() => setRows(rows.filter((x) => x !== r))}><Icon n="cross" size={18} /></button>
            </div>
          );
        })}
        <button className="soft" onClick={() => setRows([...rows, { id: newId(), name: '', v: '' }])}><Icon n="plus" size={18} />Add a bottle</button>
      </fieldset>
      <Field label={`${label} (${u})`} hint="Change this if you logged the wrong amount."><input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
    </Sheet>
  );
}

function PromptSheet({ d, today, onClose }: { d: Data; today: string; onClose: () => void }) {
  const [list, setList] = useState(() => promptsOn(d, today));
  const set = (p: Prompt, n: Partial<Prompt>) => setList(list.map((x) => (x === p ? { ...x, ...n } : x)));
  const ok = list.length > 0 && list.every((p) => p.text.trim() && shown(p).filter((o) => o.label.trim()).length > 0);
  const done = () => {
    const kept = list.map((p, order) => ({ ...p, order, text: p.text.trim(), options: p.options.filter((o) => o.label.trim()).map((o) => ({ ...o, label: o.label.trim() })) }));
    // A removed question stays on earlier days, so its history isn't lost.
    const gone = promptsOn(d, today).filter((p) => !list.some((x) => x.id === p.id)).map((p) => ({ ...p, until: today }));
    save({ prompts: [...kept, ...gone] });
    onClose();
  };
  const state = JSON.stringify(list), first = useRef(state);
  return (
    <Sheet title="Check-in questions" dirty={state !== first.current} onClose={onClose} action={<>{!ok && <p className="error" role="alert">Each question needs its text and at least one option.</p>}<button className="main" disabled={!ok} onClick={done}>Save</button></>}>
      {list.map((p, n) => (
        <fieldset className="rows group" key={p.id}>
          <legend>Question {n + 1}, {p.type === 'single' ? 'pick one' : 'pick any'}</legend>
          <input aria-label={`Question ${n + 1}`} value={p.text} maxLength={80} placeholder="Your question" onChange={(e) => set(p, { text: e.target.value })} />
          {shown(p).map((o) => (
            <div className="edit" key={o.id}>
              <input aria-label="Option" value={o.label} maxLength={40} placeholder="Option" onChange={(e) => set(p, { options: p.options.map((x) => (x === o ? { ...x, label: e.target.value } : x)) })} />
              <button className="round flat" aria-label={`Remove ${o.label || 'option'}`} onClick={() => set(p, { options: p.options.map((x) => (x === o ? { ...x, hidden: true } : x)) })}><Icon n="cross" size={18} /></button>
            </div>
          ))}
          {p.type === 'multi' && <button className="switch" role="switch" aria-checked={rates(p)} onClick={() => set(p, { rate: !rates(p) })}><span className="grow"><b>Rate from 1 to 5</b><small>Adds how strong each one was</small></span><i /></button>}
          <div className="row"><button className="chip" onClick={() => set(p, { options: [...p.options, { id: newId(), label: '' }] })}>+ Option</button><button className="chip warn" onClick={() => setList(list.filter((x) => x !== p))}>Remove question</button></div>
        </fieldset>
      ))}
      <div className="row">
        {(['single', 'multi'] as const).map((type) => (
          <button key={type} className="soft" onClick={() => setList([...list, { id: newId(), text: '', type, order: list.length, from: today, options: [{ id: newId(), label: '' }, { id: newId(), label: '' }] }])}>+ {type === 'single' ? 'Pick-one' : 'Pick-any'} question</button>
        ))}
      </div>
    </Sheet>
  );
}
