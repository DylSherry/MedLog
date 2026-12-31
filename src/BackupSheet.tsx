import { useState } from 'react';
import { ImportChoice } from './ImportChoice';
import { type Backup, type Data, makeBackup, readBackup } from './logic';
import { useLink } from './link';
import { type Locked, asLocked, unlock } from './locked';
import { commit, getData } from './store';
import { Field, Sheet, longDate } from './ui';

export function BackupSheet({ d, today, onClose, toast }: { d: Data; today: string; onClose: () => void; toast: (t: string) => void }) {
  const s = d.settings[0]!, l = useLink();
  const [error, setError] = useState('');
  const [found, setFound] = useState<Backup | null>(null);
  const [locked, setLocked] = useState<Locked | null>(null);
  const [pass, setPass] = useState('');

  const exportFile = async () => {
    setError('');
    const settings = { ...getData().settings[0]!, lastExport: today };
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
    <Sheet title="Backup file" onClose={onClose}>
      <section className="rows">
        <p className="lead">{l?.lock ? 'Your weekly backup runs by itself. You can also save a file here.' : 'Everything is stored only on this phone. Save a backup file regularly, for example to iCloud Drive.'} The file isn't locked, so keep it somewhere private.</p>
        <button className="main" onClick={exportFile}>Save a backup file</button>
        <small>{s.lastExport ? `Last saved: ${longDate(s.lastExport)}` : 'No backup file saved yet.'}</small>
        <label className="soft file">Open a backup file<input type="file" accept=".json,application/json" onChange={(e) => { read(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        {locked && <form className="confirm" onSubmit={(e) => { e.preventDefault(); open(); }}>
          <Field label="Password for this backup"><input type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
          <button className="main" disabled={!pass}>Open backup</button><button type="button" className="text wide" onClick={() => setLocked(null)}>Cancel</button></form>}
        {found && <ImportChoice found={found} onCancel={() => setFound(null)} onDone={() => { toast('Backup restored'); onClose(); }} />}
      </section>
    </Sheet>
  );
}
