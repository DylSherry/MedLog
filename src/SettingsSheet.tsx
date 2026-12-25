import { useState } from 'react';
import { type Backup, type Data, makeBackup, readBackup } from './logic';
import { AboutApp } from './AboutApp';
import { ImportChoice } from './ImportChoice';
import { useLink } from './link';
import { type Locked, asLocked, unlock } from './locked';
import { commit, getData } from './store';
import { Field, Icon, Sheet, longDate } from './ui';

export function SettingsSheet({ d, today, onClose, onColours, onLink, onFamily, toast }: { d: Data; today: string; onClose: () => void; onColours: () => void; onLink: () => void; onFamily: () => void; toast: (t: string) => void }) {
  const s = d.settings[0]!;
  const [name, setName] = useState(s.name);
  const [error, setError] = useState('');
  const [found, setFound] = useState<Backup | null>(null);
  const [locked, setLocked] = useState<Locked | null>(null);
  const [pass, setPass] = useState('');
  const l = useLink();
  const saveName = async () => { if (name.trim() !== s.name) await commit({ settings: [{ ...getData().settings[0]!, name: name.trim() }] }).catch(() => {}); };
  const close = () => { saveName(); onClose(); };

  const exportFile = async () => {
    setError('');
    const settings = { ...getData().settings[0]!, name: name.trim(), lastExport: today };
    const file = new File([JSON.stringify(makeBackup({ ...getData(), settings: [settings] }, today))], `medlog-backup-${today}.json`, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else {
        const url = URL.createObjectURL(file), a = document.createElement('a');
        a.href = url; a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
      await commit({ settings: [settings] });
    } catch (e) { if ((e as Error).name !== 'AbortError') setError("The backup couldn't be saved. Please try again."); }
  };
  const read = async (f?: File) => {
    setError(''); setFound(null); setLocked(null);
    if (!f) return;
    try { const t = await f.text(), l = asLocked(t); if (l) setLocked(l); else setFound(readBackup(t)); } catch (e) { setError((e as Error).message); }
  };
  const open = async () => {
    setError('');
    try { setFound(readBackup(await unlock(locked!, pass))); setLocked(null); setPass(''); } catch (e) { setError((e as Error).message); }
  };

  return (
    <Sheet title="Settings" onClose={close}>
      <Field label="Your name"><input value={name} maxLength={30} autoComplete="off" onChange={(e) => setName(e.target.value)} /></Field>
      <button className="link" onClick={() => { saveName(); onColours(); }}><span className="grow"><b>Colours</b><small>Change how MedLog looks</small></span><span className="peek" aria-hidden="true"><i /><i /><i /></span><Icon n="right" size={18} /></button>
      <button className="link" onClick={() => { saveName(); onLink(); }}><span className="grow"><b>Reminders and backup</b><small>{!l ? 'Not set up' : l.problem ? 'Needs attention' : [l.remind && 'Reminders on', l.lock && 'Weekly backup on'].filter(Boolean).join(', ') || 'Connected'}</small></span><Icon n="right" size={18} /></button>
      <button className="link" onClick={() => { saveName(); onFamily(); }}><span className="grow"><b>Family view</b><small>{l?.family ? 'Sharing your medicine list' : 'Let someone help with buying medicine'}</small></span><Icon n="right" size={18} /></button>
      <section className="rows">
        <h3>Backup file</h3>
        <p className="lead">{l?.lock ? 'Your weekly backup goes to the Pi. You can also save a file yourself.' : 'Everything is stored only on this phone. Save a backup file regularly, for example to iCloud Drive.'} Exported files aren't locked, so keep them somewhere private.</p>
        <button className="main" onClick={exportFile}>Export a backup</button>
        <small>{s.lastExport ? `Last export: ${longDate(s.lastExport)}` : 'No backup exported yet.'}</small>
        <label className="soft file">Import a backup<input type="file" accept=".json,application/json" onChange={(e) => { read(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        {locked && <form className="confirm" onSubmit={(e) => { e.preventDefault(); open(); }}>
          <Field label="Password for this backup"><input type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
          <button className="main" disabled={!pass}>Open backup</button><button type="button" className="text wide" onClick={() => setLocked(null)}>Cancel</button></form>}
        {found && <ImportChoice found={found} onCancel={() => setFound(null)} onDone={() => { toast('Backup restored'); onClose(); }} />}
      </section>
      <AboutApp before={saveName} toast={toast} />
      <small className="version">MedLog {__VERSION__}. Works offline.</small>
    </Sheet>
  );
}
