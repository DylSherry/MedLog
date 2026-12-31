import { useState } from 'react';
import type { Data } from './logic';
import { AboutApp } from './AboutApp';
import { useLink } from './link';
import { commit, getData } from './store';
import { Field, Icon, Sheet, longDate } from './ui';

export function SettingsSheet({ d, onClose, onColours, onLink, onFamily, onFile, onSummary, toast }: { onFile: () => void; onSummary: () => void; d: Data; onClose: () => void; onColours: () => void; onLink: () => void; onFamily: () => void; toast: (t: string) => void }) {
  const s = d.settings[0]!;
  const [name, setName] = useState(s.name);
  const l = useLink();
  const saveName = async () => { if (name.trim() !== s.name) await commit({ settings: [{ ...getData().settings[0]!, name: name.trim() }] }).catch(() => {}); };
  const close = () => { saveName(); onClose(); };

  return (
    <Sheet title="Settings" onClose={close}>
      <Field label="Your name"><input value={name} maxLength={30} autoComplete="off" onChange={(e) => setName(e.target.value)} /></Field>
      <button className="link" onClick={() => { saveName(); onColours(); }}><span className="grow"><b>Colours and text</b><small>Dark mode, colours and text size</small></span><span className="peek" aria-hidden="true"><i /><i /><i /></span><Icon n="right" size={18} /></button>
      <button className="link" onClick={() => { saveName(); onLink(); }}><span className="grow"><b>Reminders and backup</b><small>{!l ? 'Not set up' : l.problem ? 'Needs attention' : [l.remind && 'Reminders on', l.lock && 'Weekly backup on'].filter(Boolean).join(', ') || 'Connected'}</small></span><Icon n="right" size={18} /></button>
      <button className="link" onClick={() => { saveName(); onFamily(); }}><span className="grow"><b>Family view</b><small>{l?.family ? 'Sharing your medicine list' : 'Let someone help with buying medicine'}</small></span><Icon n="right" size={18} /></button>
      <button className="link" onClick={() => { saveName(); onSummary(); }}><span className="grow"><b>Doctor summary</b><small>A PDF of your medicine and symptoms</small></span><Icon n="right" size={18} /></button>
      <button className="link" onClick={() => { saveName(); onFile(); }}><span className="grow"><b>Backup file</b><small>{s.lastExport ? `Last saved ${longDate(s.lastExport)}` : 'Save or open a copy of your data'}</small></span><Icon n="right" size={18} /></button>
      <AboutApp before={saveName} toast={toast} />
      <small className="version">MedLog {__VERSION__}. Works offline.</small>
    </Sheet>
  );
}
