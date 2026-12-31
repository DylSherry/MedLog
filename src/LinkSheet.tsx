import { useState } from 'react';
import { ImportChoice } from './ImportChoice';
import { type Backup, dateOf } from './logic';
import { newLock } from './locked';
import { backupNow, canRemind, connect, disconnect, fetchBackup, listBackups, remindersOff, remindersOn, setLock, setStock, testReminder, useLink } from './link';
import { Field, Icon, Sheet, longDate } from './ui';

const when = (t: number) => { const d = new Date(t); return `${longDate(dateOf(d))}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const Switch = ({ on, title, hint, onChange, busy }: { on: boolean; title: string; hint: string; busy?: boolean; onChange: () => void }) => (
  <button className="switch" role="switch" aria-checked={on} disabled={busy} onClick={onChange}><span className="grow"><b>{title}</b><small>{hint}</small></span><i /></button>
);

export function LinkSheet({ onClose, toast }: { onClose: () => void; toast: (t: string) => void }) {
  const l = useLink();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<{ at: string; text: string } | null>(null);
  const [code, setCode] = useState('');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [changing, setChanging] = useState(false);
  const [sure, setSure] = useState(false);
  const [list, setList] = useState<{ id: string; at: number }[] | null>(null);
  const [ask, setAsk] = useState<{ id: string; at: number } | null>(null);
  const [pass, setPass] = useState('');
  const [found, setFound] = useState<Backup | null>(null);

  const go = async (at: string, f: () => Promise<unknown>) => {
    setBusy(at); setError(null);
    try { await f(); } catch (e) { setError({ at, text: (e as Error).message || 'Something went wrong. Please try again.' }); } finally { setBusy(''); }
  };
  const Err = ({ at }: { at: string }) => (error?.at === at ? <p className="error" role="alert">{error.text}</p> : null);
  const choose = (b: { id: string; at: number }, password?: string) => go('restore', async () => {
    try { setFound(await fetchBackup(b.id, password)); setAsk(null); setPass(''); } catch (e) {
      if (!password && /password/.test((e as Error).message)) setAsk(b); else throw e;
    }
  });
  const weak = p1.length > 0 && p1.length < 10 ? 'Use at least 10 characters. Three or four random words work well.' : p2 && p1 !== p2 ? "The passwords don't match." : '';

  if (!l) return (
    <Sheet title="Reminders and backup" onClose={onClose} action={<><Err at="connect" /><button className="main" disabled={!code.trim() || !!busy} onClick={() => go('connect', async () => { await connect(code); setCode(''); })}>{busy ? 'Connecting…' : 'Connect'}</button></>}>
      <p className="lead">Connect to your home server for dose reminders and a locked weekly backup.</p>
      <Field label="Connection code" hint="It starts with medlog1. Treat it like a password."><textarea className="code" rows={4} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
    </Sheet>
  );

  return (
    <Sheet title="Reminders and backup" onClose={onClose}>
      {l.problem === 'access' && <p className="error" role="alert">Your home server no longer accepts this connection. Disconnect below, then connect with a new code.</p>}
      <section className="rows">
        <h3>Reminders</h3>
        {canRemind() ? <Switch on={l.remind} busy={!!busy} title="Dose reminders" hint="Shows the time only, never what you take" onChange={() => go('remind', l.remind ? remindersOff : remindersOn)} />
          : <p className="lead">Reminders only work when you open MedLog from its Home Screen icon.</p>}
        {l.remind && <>
          <Switch on={l.stock} busy={!!busy} title="Low stock alerts" hint="When something reaches its warning level" onChange={() => go('remind', () => setStock(!l.stock))} />
          {l.problem === 'push' && <p className="error" role="alert">Reminders stopped working. Turn them off and on again.</p>}
          <button className="soft" disabled={!!busy} onClick={() => go('remind', async () => { await testReminder(); toast('Lock your phone. A test comes in 5 seconds.'); })}>Send a test reminder</button>
        </>}
        <Err at="remind" />
      </section>

      <section className="rows">
        <h3>Weekly backup</h3>
        {l.lock && !changing ? <>
          <p className="lead">{l.lastBackup ? `Last backup: ${when(l.lastBackup)}.` : 'No backup yet.'} The next one runs when you open MedLog a week later.</p>
          <button className="soft" disabled={!!busy} onClick={() => go('backup', async () => { await backupNow(); toast('Backed up'); })}>{busy === 'backup' ? 'Backing up…' : 'Back up now'}</button>
          <button className="text wide" onClick={() => setChanging(true)}>Change the backup password</button>
        </> : <form className="rows" onSubmit={(e) => { e.preventDefault(); go('backup', async () => { await setLock(await newLock(p1)); setP1(''); setP2(''); setChanging(false); toast('Weekly backup is on'); }); }}>
          <p className="lead">Choose a password to lock your backups. Without it, nobody can open them, so write it down and share it with someone you trust.{changing && ' Older backups still need the old password.'}</p>
          <Field label="Backup password"><input type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} /></Field>
          <Field label="Type it again"><input type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></Field>
          {weak && <small>{weak}</small>}
          <button className="main" disabled={!!busy || p1.length < 10 || p1 !== p2}>{busy === 'backup' ? 'Backing up…' : changing ? 'Change password' : 'Turn on weekly backup'}</button>
          {changing && <button type="button" className="text wide" onClick={() => { setChanging(false); setP1(''); setP2(''); }}>Cancel</button>}
        </form>}
        <Err at="backup" />
      </section>

      <section className="rows">
        <h3>Restore</h3>
        {found ? <ImportChoice found={found} onCancel={() => setFound(null)} onDone={() => { toast('Backup restored'); onClose(); }} />
          : ask ? <form className="rows" onSubmit={(e) => { e.preventDefault(); choose(ask, pass); }}>
            <Field label={`Password for ${when(ask.at)}`}><input type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
            <button className="main" disabled={!pass || !!busy}>{busy ? 'Opening…' : 'Open backup'}</button><button type="button" className="text wide" onClick={() => setAsk(null)}>Cancel</button></form>
            : list ? (list.length ? list.map((b) => <button key={b.id} className="link" disabled={!!busy} onClick={() => choose(b)}><span className="grow"><b>{when(b.at)}</b></span><Icon n="right" size={18} /></button>) : <p className="lead">There are no backups on your home server yet.</p>)
              : <button className="soft" disabled={!!busy} onClick={() => go('restore', async () => setList(await listBackups()))}>{busy === 'restore' ? 'Looking…' : 'See saved backups'}</button>}
        <Err at="restore" />
      </section>

      {sure ? <div className="confirm"><p>Disconnect? Reminders and weekly backups stop. Your data here and the saved backups stay.</p><div className="row"><button className="soft" onClick={() => setSure(false)}>Stay connected</button><button className="soft warn" onClick={() => go('off', disconnect)}>Disconnect</button></div></div>
        : <button className="text wide warn" onClick={() => setSure(true)}>Disconnect from your home server</button>}
    </Sheet>
  );
}
