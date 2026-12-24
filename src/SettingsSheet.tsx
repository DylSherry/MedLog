import { useState } from 'react';
import { type Backup, type Data, makeBackup, mergeData, readBackup } from './logic';
import { commit, getData, replaceAll } from './store';
import { Field, Icon, Sheet, count, longDate } from './ui';

export function SettingsSheet({ d, today, onClose, onColours, toast }: { d: Data; today: string; onClose: () => void; onColours: () => void; toast: (t: string) => void }) {
  const s = d.settings[0]!;
  const [name, setName] = useState(s.name);
  const [error, setError] = useState('');
  const [found, setFound] = useState<Backup | null>(null);
  const saveName = () => { if (name.trim() !== s.name) commit({ settings: [{ ...getData().settings[0]!, name: name.trim() }] }).catch(() => {}); };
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
    setError(''); setFound(null);
    if (!f) return;
    try { setFound(readBackup(await f.text())); } catch (e) { setError((e as Error).message); }
  };
  const load = async (data: Data) => {
    try { await replaceAll(data); toast('Backup restored'); onClose(); } catch { setError("The backup couldn't be restored. Nothing was changed."); }
  };

  return (
    <Sheet title="Settings" onClose={close}>
      <Field label="Your name"><input value={name} maxLength={30} autoComplete="off" onChange={(e) => setName(e.target.value)} /></Field>
      <button className="link" onClick={() => { saveName(); onColours(); }}><span className="grow"><b>Colours</b><small>Change how MedLog looks</small></span><span className="peek" aria-hidden="true"><i /><i /><i /></span><Icon n="right" size={18} /></button>
      <section className="rows">
        <h3>Backup</h3>
        <p className="lead">Everything is stored only on this phone. Save a backup file regularly, for example to iCloud Drive.</p>
        <button className="main" onClick={exportFile}>Export a backup</button>
        <small>{s.lastExport ? `Last export: ${longDate(s.lastExport)}` : 'No backup exported yet.'}</small>
        <label className="soft file">Import a backup<input type="file" accept=".json,application/json" onChange={(e) => { read(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        {found && (
          <div className="confirm" role="group" aria-label="Import choices">
            <p><b>Backup from {longDate(found.exported)}</b><br />{count(found.data.meds.filter((m) => !m.removed).length, 'medication')}, {count(found.data.entries.length, 'logbook note')}, {count(found.data.checkins.length, 'check-in')}</p>
            <button className="soft" onClick={() => load(mergeData(getData(), found.data))}>Merge with this phone</button>
            <small>Adds what's missing here. Where both have the same thing, this phone's version stays.</small>
            <button className="soft warn" onClick={() => load(found.data)}>Replace everything on this phone</button>
            <small>Deletes what's here now and uses only the backup. This can't be undone.</small>
            <button className="text wide" onClick={() => setFound(null)}>Cancel</button>
          </div>
        )}
      </section>
      <small className="version">MedLog {__VERSION__}. Works offline.</small>
    </Sheet>
  );
}
