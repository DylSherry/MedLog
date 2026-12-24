import { useState } from 'react';
import { type Backup, type Data, mergeData } from './logic';
import { getData, replaceAll } from './store';
import { count, longDate } from './ui';

/** What to do with an opened backup. Always asks, never overwrites by itself. */
export function ImportChoice({ found, onDone, onCancel }: { found: Backup; onDone: () => void; onCancel: () => void }) {
  const [error, setError] = useState('');
  const load = async (data: Data) => { try { await replaceAll(data); onDone(); } catch { setError("The backup couldn't be restored. Nothing was changed."); } };
  return (
    <div className="confirm" role="group" aria-label="Import choices">
      <p><b>Backup from {longDate(found.exported)}</b><br />{count(found.data.meds.filter((m) => !m.removed).length, 'medication')}, {count(found.data.entries.length, 'logbook note')}, {count(found.data.checkins.length, 'check-in')}</p>
      <button className="soft" onClick={() => load(mergeData(getData(), found.data))}>Merge with this phone</button>
      <small>Adds what's missing here. Where both have the same thing, this phone's version stays.</small>
      <button className="soft warn" onClick={() => load(found.data)}>Replace everything on this phone</button>
      <small>Deletes what's here now and uses only the backup. This can't be undone.</small>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="text wide" onClick={onCancel}>Cancel</button>
    </div>
  );
}
