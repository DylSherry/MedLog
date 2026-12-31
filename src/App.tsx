import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { dateOf, timeOf } from './logic';
import { commit, refreshDoses, setErrorHandler, useData } from './store';
import { JoinSheet } from './FamilyApp';
import { FamilySheet } from './FamilySheet';
import { Home, refillRings } from './Home';
import { Inventory } from './Inventory';
import { LinkSheet } from './LinkSheet';
import { Logbook } from './Logbook';
import { Overview } from './Overview';
import { SettingsSheet } from './SettingsSheet';
import { ThemeSheet } from './ThemeSheet';
import { useLook } from './look';
import { BackupSheet } from './BackupSheet';
import { SummarySheet } from './SummarySheet';
import { Trackers } from './Trackers';
import { Icon, useNow } from './ui';

const TABS = [['home', 'Home'], ['log', 'Logbook'], ['track', 'Trackers'], ['pill', 'Inventory'], ['chart', 'Overview']] as const;
type Tab = (typeof TABS)[number][0];
type Toast = { text: string; undo?: () => void; n: number };

export function App() {
  const d = useData(), now = useNow(), today = dateOf(now), time = timeOf(now);
  const [tab, setTab] = useState<Tab>('home');
  const [settings, setSettings] = useState<'' | 'main' | 'colours' | 'link' | 'family' | 'file' | 'summary'>('');
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState<Toast | null>(null);
  const timer = useRef(0);
  const toast = useCallback((text: string, undo?: () => void) => {
    clearTimeout(timer.current);
    setNote({ text, undo, n: Date.now() });
    timer.current = window.setTimeout(() => setNote(null), 5000);
  }, []);
  const [what, setWhat] = useState<'all' | 'doses'>('all');
  // Tapping a reminder brings up the dose it's about, or the stock. It never throws away something half-typed.
  const [jump, setJump] = useState(0);
  useEffect(() => {
    const open = (to: string) => {
      if (!['dose', 'stock', 'buy'].includes(to) || document.querySelector('dialog[data-dirty]')) return;
      setSettings(''); setAdding(false); setTab(to === 'dose' ? 'home' : 'pill'); setNote(null); setJump((n) => n + 1); window.scrollTo(0, 0);
    };
    const hash = () => { const to = location.hash.slice(1); if (to) { history.replaceState(null, '', location.pathname); open(to); } };
    const msg = (e: MessageEvent) => { if (typeof e.data?.open === 'string') open(e.data.open); };
    hash();
    window.addEventListener('hashchange', hash);
    navigator.serviceWorker?.addEventListener('message', msg);
    return () => { window.removeEventListener('hashchange', hash); navigator.serviceWorker?.removeEventListener('message', msg); };
  }, []);
  const go = (t: Tab) => { setWhat('all'); setTab(t); setNote(null); window.scrollTo(0, 0); };

  // Opening the app again after a minute or more fills the rings again. A quick switch between apps doesn't.
  const [opens, setOpens] = useState(0), left = useRef(0);
  useEffect(() => {
    const f = () => {
      if (document.hidden) left.current = Date.now();
      else if (left.current && Date.now() - left.current > 60000) { refillRings(); setOpens((n) => n + 1); }
    };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
  useLook(d.settings[0]!, tab);
  useEffect(() => setErrorHandler(() => toast("That wasn't saved. Please try again.")), [toast]);
  useEffect(() => { refreshDoses().catch(() => {}); }, [today]);

  if (!d.settings[0]!.name && !welcomed()) return <Welcome />;
  return (
    <>
      {tab === 'home' && <Home key={today} opens={opens} d={d} today={today} time={time} go={go} toast={toast} onSettings={() => setSettings('main')} onLink={() => setSettings('link')} jump={jump} onDoses={() => { go('chart'); setWhat('doses'); }} onAddMed={() => { go('pill'); setAdding(true); }} />}
      {tab === 'log' && <Logbook key={today} d={d} today={today} toast={toast} />}
      {tab === 'track' && <Trackers key={today} d={d} today={today} toast={toast} />}
      {tab === 'pill' && <Inventory d={d} today={today} time={time} adding={adding} setAdding={setAdding} toast={toast} />}
      {tab === 'chart' && <Overview key={today} d={d} today={today} first={what} onSummary={() => setSettings('summary')} />}
      {settings === 'main' && <SettingsSheet d={d} toast={toast} onClose={() => setSettings('')} onColours={() => setSettings('colours')} onLink={() => setSettings('link')} onFamily={() => setSettings('family')} onFile={() => setSettings('file')} onSummary={() => setSettings('summary')} />}
      {settings === 'file' && <BackupSheet d={d} today={today} toast={toast} onClose={() => setSettings('')} />}
      {settings === 'summary' && <SummarySheet d={d} today={today} onClose={() => setSettings('')} />}
      {settings === 'family' && <FamilySheet onClose={() => setSettings('')} onLink={() => setSettings('link')} toast={toast} />}
      {settings === 'link' && <LinkSheet toast={toast} onClose={() => setSettings('')} />}
      {settings === 'colours' && <ThemeSheet onClose={() => setSettings('')} />}
      <div className="toast-area" role="status">{note && <div className="toast" key={note.n}>{note.text}{note.undo && <button onClick={() => { note.undo!(); setNote(null); }}>Undo</button>}</div>}</div>
      <nav aria-label="Main" style={{ '--tab': TABS.findIndex(([k]) => k === tab) } as CSSProperties}>{TABS.map(([k, l]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => go(k)}><Icon n={k} fill={tab === k && k !== 'chart'} />{l}</button>)}</nav>
    </>
  );
}

const welcomed = () => { try { return localStorage.getItem('welcomed') === '1'; } catch { return false; } };

function Welcome() {
  const [name, setName] = useState(''), s = useData().settings[0]!;
  const [join, setJoin] = useState(false);
  const start = () => {
    try { localStorage.setItem('welcomed', '1'); } catch { /* she'll just see this once more */ }
    commit({ settings: [{ ...s, name: name.trim() }] }).catch(() => {});
  };
  return (
    <main className="welcome">
      <img src="./icon-192.png" alt="" width="84" height="84" />
      <h1>Welcome to MedLog</h1>
      <p className="lead">Keep track of your medicine, how you feel and your water. Everything stays on this phone.</p>
      <form onSubmit={(e) => { e.preventDefault(); start(); }}>
        <label className="field"><span>What's your name? (optional)</span><input value={name} maxLength={30} autoComplete="given-name" onChange={(e) => setName(e.target.value)} /></label>
        <button className="main">Start</button>
      </form>
      <button className="text wide" onClick={() => setJoin(true)}>I have a family code</button>
      {join && <JoinSheet onClose={() => setJoin(false)} />}
    </main>
  );
}
