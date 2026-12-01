import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../AppContext';
import { SheetHead } from '../components/Sheet';
import { CENT, cname } from '../lib/countries';
import { DET, LightDetail, isDetail, store } from '../lib/store';
import { fmt } from '../lib/util';
import { FEAT, loadWorld } from '../lib/world';
import { LightRows } from './LightRows';

export function ExplorePanel() {
  const { lights, close, open, discover, map } = useApp();
  const [latest, setLatest] = useState<LightDetail[] | null | 'err'>(null);
  const [country, setCountry] = useState('');
  const [inCountry, setInCountry] = useState<LightDetail[] | null | 'err' | 'loading'>(null);
  const by = useMemo(() => { const m = new Map<string, number>(); for (const L of lights) m.set(L.country, (m.get(L.country) || 0) + 1); return m; }, [lights]);
  const cs = useMemo(() => [...by.keys()].map((c) => ({ c, n: cname(c) })).sort((a, b) => a.n.localeCompare(b.n)), [by]);

  useEffect(() => { loadWorld(); }, []);
  useEffect(() => { if (lights.length) store.recent().then((a) => { a.forEach((d) => DET.set(d.id, d)); setLatest(a); }).catch(() => setLatest('err')); }, []);  // eslint-disable-line
  const pickCountry = async (c: string) => {
    setCountry(c);
    if (!c) { setInCountry(null); return; }
    const ce = CENT[c], f = FEAT.get(c); if (ce) map.current?.flyTo(ce[0], ce[1], f && f.r > .35 ? 3.4 : 5.2, true);
    setInCountry('loading');
    try { const a = await store.inCountry(c); a.forEach((d) => DET.set(d.id, d)); setInCountry(a); } catch { setInCountry('err'); }
  };

  if (!lights.length) return (
    <>
      <SheetHead title="Explore lights" onClose={close} />
      <div className="sh-b">
        <p className="prose" style={{ margin: 0, color: '#c9d5ea' }}>No lightsticks have been lit yet. The arena is waiting for its first light.</p>
        <button className="primary" style={{ marginTop: 16 }} onClick={() => open({ kind: 'form' })}>Light your lightstick</button>
      </div>
    </>
  );
  return (
    <>
      <SheetHead title="Explore lights" onClose={close} />
      <div className="sh-b">
        <p className="meta" style={{ margin: '0 0 14px' }}>Tap any glowing point on the map, or let the world surprise you.</p>
        <button className="primary" onClick={() => discover()}>Discover a random lightstick</button>
        <label className="lbl" htmlFor="eCountry">Explore by country</label>
        <select className="in" id="eCountry" value={country} onChange={(e) => pickCountry(e.target.value)}>
          <option value="">Choose a country</option>
          {cs.map((o) => <option key={o.c} value={o.c}>{o.n} ({fmt(by.get(o.c) || 0)})</option>)}
        </select>
        {inCountry === 'loading' ? <p className="meta">Loading…</p> : inCountry === 'err' ? <p className="meta">Could not load lights right now.</p> : inCountry ? <LightRows items={inCountry} /> : null}
        <span className="lbl">Latest lightsticks</span>
        {latest === null ? <p className="meta">Loading…</p> : latest === 'err' ? <p className="meta">Could not load lights right now.</p> : <LightRows items={latest} />}
      </div>
    </>
  );
}

export function GroupPanel({ ids, n }: { ids: string[]; n: number }) {
  const { close } = useApp();
  const [items, setItems] = useState<LightDetail[] | null | 'err'>(null);
  useEffect(() => { store.byIds(ids).then((a) => { const ok = a.filter(isDetail); ok.forEach((d) => DET.set(d.id, d)); setItems(ok); }).catch(() => setItems('err')); }, [ids]);
  return (
    <>
      <SheetHead title={`${fmt(n)} lightsticks here`} onClose={close} />
      <div className="sh-b">
        <p className="meta" style={{ margin: 0 }}>Fans shining from the same corner of the world.</p>
        {items === null ? <p className="meta">Loading…</p> : items === 'err' ? <p className="meta">Could not load these lights right now.</p> : (
          <>
            <LightRows items={items} />
            {n > items.length ? <p className="note" style={{ textAlign: 'left' }}>Zoom in to see more of the {fmt(n)} lights here.</p> : null}
          </>
        )}
      </div>
    </>
  );
}
