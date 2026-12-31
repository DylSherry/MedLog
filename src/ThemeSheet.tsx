import type { Settings } from './logic';
import { commit, getData, useData } from './store';
import { type Backdrop, type Colour, COLOURS, GREY, MIXES, SECTION, type Theme, readTheme, sameTheme } from './theme';
import { Icon, Seg, Sheet } from './ui';

const put = (x: Pick<Settings, 'look' | 'text'>) => { commit({ settings: [{ ...getData().settings[0]!, ...x }] }).catch(() => {}); };
const set = (theme: Theme) => { commit({ settings: [{ ...getData().settings[0]!, theme }] }).catch(() => {}); };

function Preview({ t }: { t: Theme }) {
  const b = t.bg === 'grey' ? GREY : COLOURS[t.bg], m = COLOURS[t.main], a = COLOURS[t.accent];
  const dots = t.each ? Object.values(SECTION).map((c) => COLOURS[c].pri) : [m.med, a.pri, b.rest];
  return (
    <span className="mini" style={{ background: b.bg }} aria-hidden="true">
      <span className="mini-dots">{dots.map((c, i) => <i key={i} style={{ background: c }} />)}</span>
      <span className="mini-hero" style={{ background: t.each ? `linear-gradient(90deg,${dots.map((c, i) => `${c} ${i * 20}% ${(i + 1) * 20}%`).join(',')})` : m.pri }}><i /></span>
      <span className="mini-row"><i style={{ background: a.pri }} /><i style={{ background: b.track }} /><i style={{ background: b.track }} /></span>
    </span>
  );
}

function Swatches<T extends Backdrop>({ label, hint, value, options, onChange }: { label: string; hint: string; value: T; options: T[]; onChange: (c: T) => void }) {
  return (
    <fieldset className="rows"><legend>{label}</legend><small>{hint}</small>
      <div className="swatches">{options.map((c) => {
        const s = c === 'grey' ? { name: GREY.name, fill: '#fff', ink: GREY.text } : { name: COLOURS[c as Colour].name, fill: COLOURS[c as Colour].pri, ink: COLOURS[c as Colour].ink };
        return <button key={c} aria-label={s.name} aria-pressed={c === value} style={{ background: s.fill, color: s.ink }} onClick={() => onChange(c)}>{c === value && <Icon n="tick" size={20} />}</button>;
      })}</div>
    </fieldset>
  );
}

export function ThemeSheet({ onClose, simple }: { onClose: () => void; simple?: boolean }) {
  const s = useData().settings[0]!, t = readTheme(s.theme), all = Object.keys(COLOURS) as Colour[];
  return (
    <Sheet title="Colours and text" onClose={onClose}>
      <section className="rows">
        <h3>Light or dark</h3>
        <Seg label="Light or dark" value={s.look ?? 'phone'} options={[['phone', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']]} onChange={(v) => put({ look: v === 'phone' ? undefined : v })} />
      </section>
      <section className="rows">
        <h3>Text size</h3>
        <Seg label="Text size" value={s.text ?? 'phone'} options={[['phone', 'Match phone'], ['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']]} onChange={(v) => put({ text: v === 'phone' ? undefined : v })} />
      </section>
      <section className="rows">
        <h3>Colour mixes</h3>
        <div className="mixes">{MIXES.filter(([, m]) => !simple || !m.each).map(([name, m]) => <button key={name} aria-pressed={sameTheme(m, t)} onClick={() => set(m)}><Preview t={m} /><b>{name}</b></button>)}</div>
      </section>
      <section className="rows make">
        <h3>Make your own</h3>
        {!simple && <button className="switch" role="switch" aria-checked={!!t.each} onClick={() => set({ ...t, each: !t.each })}>
          <span className="grow"><b>A different colour for each section</b><small>Home, Logbook, Trackers, Inventory and Overview</small></span><i />
        </button>}
        {!t.each && <>
          <Swatches label="Main colour" hint="Your next dose and the big buttons" value={t.main} options={all} onChange={(main) => set({ ...t, main })} />
          <Swatches label="Accent" hint="The menu, tags and anything you've picked" value={t.accent} options={all} onChange={(accent) => set({ ...t, accent })} />
        </>}
        <Swatches<Backdrop> label="Background" hint="The page behind the cards" value={t.bg} options={['grey', ...all]} onChange={(bg) => set({ ...t, bg })} />
      </section>
      <small className="version">Green ticks, missed and due colours keep their meaning in every theme.</small>
    </Sheet>
  );
}
