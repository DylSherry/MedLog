import { useState } from 'react';
import { scheduleText } from './Inventory';
import { pausedText } from './RefillDay';
import { type Data, addDays, isPaused } from './logic';
import { type Parts, longest, summaryPdf } from './summary';
import { Field, Seg, Sheet } from './ui';

const WHAT: [keyof Parts, string, string][] = [
  ['meds', 'Current medicines', 'With doses, times and your notes'],
  ['doses', 'Doses', 'Taken, missed and as needed'],
  ['mood', 'Symptoms and mood', 'With how strong they were'],
  ['water', 'Water', 'Your daily average'],
  ['notes', 'Logbook entries', 'Everything you wrote, word for word'],
];

export function SummarySheet({ d, today, onClose }: { d: Data; today: string; onClose: () => void }) {
  const [span, setSpan] = useState<'30' | '90' | 'custom'>('30'), [from, setFrom] = useState(addDays(today, -29)), [to, setTo] = useState(today);
  const [parts, setParts] = useState<Parts>({ meds: true, doses: true, mood: true, water: true, notes: false }), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const a = span === 'custom' ? from : addDays(today, 1 - +span), b = span === 'custom' ? to : today;
  const wrong = !a || !b || a > b || b > today ? 'Check the dates.' : !longest(a, b) ? 'Choose a year or less.' : !Object.values(parts).some(Boolean) ? 'Choose at least one thing to include.' : '';
  const make = async () => {
    setBusy(true); setError('');
    try {
      const { bytes } = summaryPdf(d, a, b, today, parts, (m) => scheduleText(m.schedule) + (isPaused(m, today) ? `. ${pausedText(m.pause, today)}` : '')), file = new File([bytes], `health-summary-${b}.pdf`, { type: 'application/pdf' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else {
        const url = URL.createObjectURL(file), l = document.createElement('a');
        l.href = url; l.download = file.name; l.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    } catch (e) { if ((e as Error).name !== 'AbortError') setError("The PDF couldn't be made. Please try again."); } finally { setBusy(false); }
  };
  return (
    <Sheet title="Doctor summary" onClose={onClose} action={<>{(error || wrong) && <p className="error" role="alert">{error || wrong}</p>}<button className="main" disabled={!!wrong || busy} onClick={make}>{busy ? 'Making it…' : 'Make the PDF'}</button></>}>
      <p className="lead">A summary to print, or to save or send yourself. It's made on this phone and goes only where you send it.</p>
      <Seg label="Time" value={span} options={[['30', '30 days'], ['90', '90 days'], ['custom', 'Custom']]} onChange={setSpan} />
      {span === 'custom' && <div className="two"><Field label="From"><input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="To"><input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} /></Field></div>}
      <section className="rows"><h3>Include</h3>
        {WHAT.map(([k, title, hint]) => <button key={k} className="switch" role="switch" aria-checked={parts[k]} onClick={() => setParts({ ...parts, [k]: !parts[k] })}><span className="grow"><b>{title}</b><small>{hint}</small></span><i /></button>)}
      </section>
    </Sheet>
  );
}
