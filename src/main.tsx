import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource-variable/figtree';
import './style.css';
import { App } from './App';
import { FamilyApp } from './FamilyApp';
import { loadView, useView } from './family';
import { startLink } from './link';
import { start } from './store';
import { applySavedTheme } from './theme';

applySavedTheme();

// New versions load while the app is in the background, so nothing reloads while she's typing.
let waiting = false;
const update = registerSW({
  immediate: true,
  onNeedRefresh: () => { waiting = true; },
  // An app that stays open for days still finds new versions.
  onRegisteredSW: (_url, reg) => document.addEventListener('visibilitychange', () => { if (!document.hidden && navigator.onLine) reg?.update().catch(() => {}); }),
});
document.addEventListener('visibilitychange', () => { if (document.hidden && waiting) { waiting = false; update(true); } });

// On iPhone, Safari and the Home Screen app keep separate data, so she should start in the right one.
const inSafari = (navigator as { standalone?: boolean }).standalone === false;

function Root() {
  const [ok, setOk] = useState(!inSafari), view = useView();
  if (ok) return view ? <FamilyApp view={view} /> : <App />;
  return (
    <main className="welcome">
      <img src="./icon-192.png" alt="" width="84" height="84" />
      <h1>Add MedLog to your Home Screen</h1>
      <ol className="steps">
        <li>Tap the Share button. If you don't see it, tap the three dots first.</li>
        <li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
        <li>Open MedLog from its new icon.</li>
      </ol>
      <p className="lead">Do this before you add anything. What you enter here in the browser won't show up in the app.</p>
      <button className="text wide" onClick={() => setOk(true)}>Just look around in the browser</button>
    </main>
  );
}

const root = createRoot(document.getElementById('root')!);
start().then(loadView).then(
  () => { root.render(<StrictMode><Root /></StrictMode>); startLink(); },
  () => root.render(<main className="welcome"><h1>MedLog couldn't open your data</h1><p className="lead">Close the app fully and open it again. Don't delete the app, because your data is stored in it.</p><button className="main" onClick={() => location.reload()}>Try again</button></main>),
);
