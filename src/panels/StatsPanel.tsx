import { GOAL } from '../config';
import { useApp } from '../AppContext';
import { SheetHead } from '../components/Sheet';
import { fmt } from '../lib/util';
import { flag, topCountries } from './CountriesPanel';

export function StatsPanel() {
  const { lights, local, close, open } = useApp();
  const n = lights.length, cs = new Set(lights.map((l) => l.country)).size, pct = (n / GOAL) * 100;
  const b = lights.filter((l) => l.color === 'blue').length;
  return (
    <>
      <SheetHead title="Five Boys. One World. A Million Lights." onClose={close} />
      <div className="sh-b">
        <div className="big">{fmt(n)}</div><div className="meta">lightsticks lit of a collective goal of {fmt(GOAL)}</div>
        <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={GOAL} aria-valuenow={n}><i style={{ width: Math.min(100, pct) + '%' }} /></div>
        <div className="meta">{pct < .01 && n ? '<0.01' : pct.toFixed(pct < 1 ? 2 : 1)}% of the way · {fmt(GOAL - Math.min(n, GOAL))} lights to go</div>
        <div className="row2" style={{ marginTop: 18 }}>
          <div><div className="big" style={{ fontSize: 30 }}>{fmt(cs)}</div><div className="meta">countries represented</div></div>
          <div><div className="big" style={{ fontSize: 30 }}>{fmt(b)} · {fmt(n - b)}</div><div className="meta">Millennium blue · white</div></div>
        </div>
        {n ? (
          <button className="top3" onClick={() => open({ kind: 'countries' })}>
            <span className="lbl" style={{ margin: '0 0 8px' }}>Shining brightest</span>
            {topCountries(lights, 'all', 3).rows.map((r, i) => (
              <span key={r.code} className="t3"><b>{i + 1}</b> <span aria-hidden="true">{flag(r.code)}</span> {r.name} <em>{fmt(r.count)}</em></span>
            ))}
            <span className="more">See all countries →</span>
          </button>
        ) : null}
        {local ? <p className="note" style={{ textAlign: 'left', marginTop: 16 }}>Preview mode: lights are saved on this device only.</p> : null}
        <button className="primary" style={{ marginTop: 20 }} onClick={() => open({ kind: 'form' })}>Light your lightstick</button>
      </div>
    </>
  );
}
