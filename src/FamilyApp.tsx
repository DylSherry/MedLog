import { useCallback, useEffect, useRef, useState } from 'react';
import { AboutApp } from './AboutApp';
import { type View, alertsOff, alertsOn, cancelBought, join, leave, markBought, refresh, testAlert } from './family';
import { canRemind } from './link';
import { dateOf, refillDays, timeOf } from './logic';
import { RefillDay, dateText, pausedText, useOrder } from './RefillDay';
import type { Share } from './share';
import { useData } from './store';
import { ThemeSheet } from './ThemeSheet';
import { useLook } from './look';
import { Field, Icon, Sheet, count, num, shortDate, useNow } from './ui';

export function JoinSheet({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const go = async () => { setBusy(true); setError(''); try { await join(code); } catch (e) { setError((e as Error).message); setBusy(false); } };
  return (
    <Sheet title="Join the family view" onClose={onClose} action={<>{error && <p className="error" role="alert">{error}</p>}<button className="main" disabled={!code.trim() || busy} onClick={go}>{busy ? 'Joining…' : 'Join'}</button></>}>
      <p className="lead">See which medicines are running low and when to buy more. The person sharing finds the code in their MedLog, under Settings, Family view.</p>
      <Field label="Family code" hint="It starts with medfam1."><textarea className="code" rows={5} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
    </Sheet>
  );
}

export function FamilyApp({ view }: { view: View }) {
  const now = useNow(), today = dateOf(now), time = timeOf(now), s = view.share;
  const [sheet, setSheet] = useState<'' | 'settings' | 'colours'>(''), [buy, setBuy] = useState<Share['meds'][number] | null>(null);
  const [error, setError] = useState(''), [note, setNote] = useState(''), timer = useRef(0);
  useLook(useData().settings[0]!, 'home');
  const toast = useCallback((t: string) => { clearTimeout(timer.current); setNote(t); timer.current = window.setTimeout(() => setNote(''), 5000); }, []);
  const load = useCallback(() => { refresh().then(() => setError(''), (e) => setError((e as Error).message)); }, []);
  useEffect(() => {
    load();
    const f = () => { if (!document.hidden) load(); }, t = setInterval(f, 60000);
    document.addEventListener('visibilitychange', f); window.addEventListener('online', f);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); window.removeEventListener('online', f); };
  }, [load]);

  const at = s && new Date(s.at), when = at && (dateOf(at) === today ? `today at ${timeOf(at)}` : `${shortDate(dateOf(at))} at ${timeOf(at)}`);
  const order = useOrder(), meds = order.sort((s?.meds ?? []).map((m) => ({ ...m, by: m.buyBy })));
  // What she has already bought is off the shopping list, even before it's added to the stock.
  const toBuy = meds.filter((m) => !view.bought.some((b) => b.medId === m.id)), next = refillDays(toBuy, today)[0];
  const taken = s?.doses.filter((x) => x.state === 'taken').length ?? 0;
  const row = (m: (typeof meds)[number]) => {
    const waiting = view.bought.filter((b) => b.medId === m.id), out = !!m.buyBy && m.buyBy <= today;
    return (
      <li key={m.id}>
        <span className="grow"><b>{m.name}</b><small>{count(m.stock, m.unit)} left. {pausedText(m.paused, today) && !out ? pausedText(m.paused, today) : m.buyBy === null ? 'Enough for over two years' : out ? 'Needed now' : `Lasts until ${dateText(m.buyBy, today)}`}</small>
          {waiting.map((b) => <small key={b.id} className="wait">{count(b.n, b.unit)} bought, waiting to be added <button className="text" onClick={() => cancelBought(b.id).catch((e) => toast((e as Error).message))}>Undo</button></small>)}</span>
        {!waiting.length && <button className={`chip ${next?.items.includes(m) ? 'on' : ''}`} aria-label={`Bought ${m.name}`} onClick={() => setBuy(m)}>Bought</button>}
      </li>
    );
  };

  return (
    <>
      <main className="family">
        <header className="head"><div><span className="sub">Family view</span><h1>{s?.name ? `${s.name}'s medicine` : 'Shared medicine'}</h1></div>
          <button className="round" aria-label="Settings" onClick={() => setSheet('settings')}><Icon n="settings" /></button></header>
        {view.off ? <section className="card empty"><span className="badge calm"><Icon n="bag" /></span><h2>Sharing has stopped</h2><p>The list is no longer shared with this phone. To see it again, ask for a new code.</p><button className="main" onClick={() => leave()}>Enter a new code</button></section>
          : !s ? <section className="card empty"><span className="badge calm"><Icon n="bag" /></span><h2>Nothing shared yet</h2><p>The list will show up here soon.</p></section> : <>
            <p className="sub">{error ? `${error} Showing the list from ${when}.` : `Last updated ${when}`}</p>
            {!meds.length ? <p className="lead">No medicines are being shared.</p> : <>
              {next ? <RefillDay items={toBuy} today={today} /> : <section className="card notice"><span className="badge good"><Icon n="tick" /></span><span className="grow"><b>Nothing to buy</b><small>{view.bought.length ? 'What you bought is waiting to be added' : 'Everything is well stocked'}</small></span></section>}
              <section className="block">
                <div className="title"><h2>All medicines</h2></div>
                {meds.length > 1 && order.control}
                <ul className="card buy">{meds.map(row)}</ul>
              </section></>}
            <section className="block">
              <div className="title"><h2>Today's doses</h2>{s.date === today && s.doses.length > 0 && <span className="sub">{taken} of {s.doses.length} taken</span>}</div>
              {s.date !== today ? <p className="lead">No update yet today. This fills in when {s.name || 'they'} next open{s.name ? 's' : ''} MedLog.</p> : !s.doses.length ? <p className="lead">No doses today.</p> : (
                <ul className="card doses">{s.doses.map((x, i) => (
                  <li key={i}><div className={`dose ${x.state}`}><span className="node">{x.state === 'taken' ? <Icon n="tick" size={19} /> : x.state === 'missed' ? <Icon n="cross" size={16} /> : null}</span>
                    <span className="grow"><b>{x.name}</b><small>{count(x.units, x.unit)}</small></span>
                    <span className="end"><b>{x.time}</b><small>{x.state === 'taken' ? 'Taken' : x.state === 'missed' ? 'Missed' : x.time <= time ? 'Not marked yet' : 'Later'}</small></span></div></li>))}</ul>
              )}
            </section></>}
      </main>
      {buy && <BuySheet m={buy} onClose={() => setBuy(null)} toast={toast} />}
      {sheet === 'settings' && <FamilySettings view={view} onClose={() => setSheet('')} onColours={() => setSheet('colours')} toast={toast} />}
      {sheet === 'colours' && <ThemeSheet simple onClose={() => setSheet('')} />}
      <div className="toast-area low" role="status">{note && <div className="toast">{note}</div>}</div>
    </>
  );
}

function BuySheet({ m, onClose, toast }: { m: Share['meds'][number]; onClose: () => void; toast: (t: string) => void }) {
  const [v, setV] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), n = num(v), ok = n > 0 && n <= 1e5;
  const go = async () => {
    setBusy(true); setError('');
    try { await markBought({ medId: m.id, name: m.name, unit: m.unit, n, at: Date.now() }); toast('Marked as bought'); onClose(); } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <Sheet title={`Bought ${m.name}`} onClose={onClose} dirty={!!v.trim() && !busy} action={<>{error && <p className="error" role="alert">{error}</p>}<button className="main" disabled={!ok || busy} onClick={go}>{busy ? 'Saving…' : 'Mark as bought'}</button></>}>
      <Field label={`How many ${count(2, m.unit).slice(2)}?`} hint={`The total, not the number of boxes.${m.need ? ` ${m.days ?? 30} days is ${count(m.need, m.unit)}.` : ''}`}><input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} /></Field>
      <p className="lead">It joins the stock once it's been checked and added on the other phone.</p>
    </Sheet>
  );
}

function FamilySettings({ view, onClose, onColours, toast }: { view: View; onClose: () => void; onColours: () => void; toast: (t: string) => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [sure, setSure] = useState(false);
  const go = async (f: () => Promise<unknown>) => { setBusy(true); setError(''); try { await f(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return (
    <Sheet title="Settings" onClose={onClose}>
      {!view.off && (canRemind() ? <button className="switch" role="switch" aria-checked={view.alerts} disabled={busy} onClick={() => go(view.alerts ? alertsOff : alertsOn)}><span className="grow"><b>Buying alerts</b><small>A week before something is needed, without naming it</small></span><i /></button>
        : <p className="lead">Alerts only work when you open MedLog from its Home Screen icon.</p>)}
      {view.alerts && <button className="soft" disabled={busy} onClick={() => go(async () => { await testAlert(); toast('Lock your phone. A test comes in 5 seconds.'); })}>Send a test alert</button>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="link" onClick={onColours}><span className="grow"><b>Colours and text</b><small>Dark mode, colours and text size</small></span><span className="peek" aria-hidden="true"><i /><i /><i /></span><Icon n="right" size={18} /></button>
      <AboutApp toast={toast} />
      {sure ? <div className="confirm"><p>Leave the family view? The list goes from this phone. You'll need the code to join again.</p><div className="row"><button className="soft" onClick={() => setSure(false)}>Stay</button><button className="soft warn" onClick={() => go(leave)}>Leave</button></div></div>
        : <button className="text wide warn" onClick={() => setSure(true)}>Leave the family view</button>}
      <small className="version">MedLog {__VERSION__}</small>
    </Sheet>
  );
}
