import { useState } from 'react';
import { Icon } from './ui';
import { findUpdate, installUpdate } from './update';

/** Sharing the app and updating it. The same in both Settings screens. */
export function AboutApp({ before, toast }: { before?: () => Promise<unknown>; toast: (t: string) => void }) {
  const [state, setState] = useState<'' | 'checking' | 'latest' | 'updating'>(''), [found, setFound] = useState(''), [error, setError] = useState(''), [link, setLink] = useState('');

  const share = async () => {
    const url = new URL('./', location.href).href; // the plain address: no codes and no data
    try {
      if (navigator.share) await navigator.share({ title: 'MedLog', text: 'MedLog, a private log for medication, wellbeing and water.', url });
      else { await navigator.clipboard.writeText(url); toast('Link copied'); }
    } catch (e) { if ((e as Error).name !== 'AbortError') setLink(url); }
  };
  const check = async () => {
    setState('checking'); setError('');
    try { const v = await findUpdate(); setFound(v ?? ''); setState(v ? '' : 'latest'); } catch (e) { setError((e as Error).message); setState(''); }
  };
  const update = async () => {
    setState('updating'); setError('');
    try { await before?.(); await installUpdate(); } catch (e) { setError((e as Error).message); setState(''); }
  };

  return (
    <section className="rows">
      <h3>About MedLog</h3>
      <button className="link" onClick={share}><span className="grow"><b>Share MedLog</b><small>Sends the app's link, never your data</small></span><Icon n="share" size={20} /></button>
      {link && <p className="lead">Share this link: <b className="address">{link}</b></p>}
      {found ? <div className="confirm"><p role="status"><b>Version {found} is available.</b> You have {__VERSION__}. Updating keeps everything you've logged.</p><button className="main" disabled={state === 'updating'} onClick={update}>{state === 'updating' ? 'Updating…' : 'Update now'}</button></div>
        : <button className="link" disabled={state === 'checking'} onClick={check}><span className="grow"><b>Check for updates</b><small role="status">{state === 'checking' ? 'Checking…' : state === 'latest' ? `You have the latest version, ${__VERSION__}` : `You have version ${__VERSION__}`}</small></span><Icon n={state === 'latest' ? 'tick' : 'refresh'} size={20} /></button>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
