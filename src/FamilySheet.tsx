import { useState } from 'react';
import { familyCode, shareOff, shareOn, useLink } from './link';
import { commit, getData, useData } from './store';
import { Field, Sheet } from './ui';

/** Her controls for the family view: what is shared, the code, and turning it off. */
export function FamilySheet({ onClose, onLink, toast }: { onClose: () => void; onLink: () => void; toast: (t: string) => void }) {
  const l = useLink(), meds = useData().meds.filter((m) => !m.removed).sort((a, b) => a.name.localeCompare(b.name));
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [sure, setSure] = useState(false), [code, setCode] = useState(false);
  const go = async (f: () => Promise<unknown>) => { setBusy(true); setError(''); try { await f(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const what = <ul className="points"><li><b>They can see:</b> each medicine's name, how much is left, when to buy more and how much, and which of today's scheduled doses you've taken or missed.</li><li><b>They can't see:</b> your logbook, mood, symptoms, water, your notes, or anything you take as needed.</li></ul>;
  const Err = () => (error ? <p className="error" role="alert">{error}</p> : null);

  if (!l) return <Sheet title="Family view" onClose={onClose} action={<button className="main" onClick={onLink}>Connect your home server</button>}><p className="lead">Let someone who buys your medicine see what's running low. It works through your home server, so connect to that first.</p>{what}</Sheet>;
  if (!l.family) return (
    <Sheet title="Family view" onClose={onClose} action={<><Err /><button className="main" disabled={busy} onClick={() => go(shareOn)}>{busy ? 'Turning on…' : 'Start sharing'}</button></>}>
      <p className="lead">Let someone who buys your medicine see what's running low.</p>{what}
      <p className="lead">You can hide any medicine, and stop sharing whenever you like. The list is locked, so the server can't read it.</p>
    </Sheet>
  );
  const text = familyCode(l);
  return (
    <Sheet title="Family view" onClose={onClose}>
      <p className="lead">{l.family.joined ? 'Sharing is on, and someone has joined.' : 'Sharing is on. Nobody has joined yet.'}</p>
      <section className="rows">
        <h3>Family code</h3>
        <small>On their phone: open MedLog, tap "I have a family code" and paste this. Anyone with the code can see your list, so send it only to them.</small>
        {code ? <>
          <Field label="Code"><textarea className="code" readOnly rows={5} value={text} onFocus={(e) => e.target.select()} /></Field>
          <button className="soft" onClick={() => navigator.clipboard.writeText(text).then(() => toast('Code copied'), () => setError('Press and hold the code to copy it.'))}>Copy the code</button>
          {'share' in navigator && <button className="soft" onClick={() => { navigator.share({ text }).catch(() => {}); }}>Send it</button>}
        </> : <button className="soft" onClick={() => setCode(true)}>Show the code</button>}
      </section>
      <section className="rows">
        <h3>What they can see</h3>{what}
        {meds.map((m) => <button key={m.id} className="switch" role="switch" aria-checked={!m.hidden} onClick={() => { const { hidden: _, ...x } = getData().meds.find((y) => y.id === m.id)!; commit({ meds: [m.hidden ? x : { ...x, hidden: true }] }).catch(() => {}); }}><span className="grow"><b>{m.name}</b><small>{m.hidden ? 'Hidden' : 'Shared'}</small></span><i /></button>)}
      </section>
      <Err />
      {sure ? <div className="confirm"><p>Stop sharing? Their list disappears and the code stops working. To share again, you'll send a new code.</p><div className="row"><button className="soft" onClick={() => setSure(false)}>Keep sharing</button><button className="soft warn" disabled={busy} onClick={() => go(async () => { await shareOff(); setSure(false); setCode(false); })}>Stop sharing</button></div></div>
        : <button className="text wide warn" onClick={() => setSure(true)}>Stop sharing</button>}
    </Sheet>
  );
}
