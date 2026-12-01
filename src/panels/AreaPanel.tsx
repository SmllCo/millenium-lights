import { useState } from 'react';
import { useApp } from '../AppContext';
import { SheetHead } from '../components/Sheet';
import { CENT, COUNTRIES, guessCountry } from '../lib/countries';
import { mine } from '../lib/store';
import { FEAT, loadWorld } from '../lib/world';
import { useEffect } from 'react';

export function AreaPanel() {
  const { close, map, points } = useApp();
  const own = mine.all().map((m) => points.get(m.id)).filter(Boolean).pop();
  const [c, setC] = useState(() => guessCountry(own?.country));
  const [err, setErr] = useState('');
  const [finding, setFinding] = useState(false);
  useEffect(() => { loadWorld(); }, []);
  const go = (code = c) => {
    if (!code) return;
    const f = FEAT.get(code), big = f && f.r > .35, tiny = f && f.r < .06;
    close(); map.current?.flyTo(CENT[code][0], CENT[code][1], big ? 3.4 : tiny ? 8.5 : 5.6, false);
  };
  const locate = () => {
    setErr('');
    if (!navigator.geolocation) return setErr('Location isn’t available here — choose your country instead.');
    setFinding(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { close(); map.current?.flyTo(p.coords.longitude, p.coords.latitude, 11.5, false); },
      () => { setFinding(false); setErr('Location isn’t available — choose your country instead.'); },
      { timeout: 10000, maximumAge: 6e5, enableHighAccuracy: false },
    );
  };
  return (
    <>
      <SheetHead title="Go to your area" onClose={close} />
      <div className="sh-b">
        <p className="meta" style={{ margin: '0 0 14px' }}>Zoom into your part of the world and see the lights around you.</p>
        <button className="primary" onClick={locate}>{finding ? 'Finding your area…' : 'Use my location'}</button>
        <p className="note" style={{ textAlign: 'left' }}>Used once to move the map. Never saved or shared.</p>
        <label className="lbl" htmlFor="aC">Or choose a country</label>
        <div className="copy" style={{ marginTop: 0 }}>
          <select className="in" id="aC" value={c} onChange={(e) => { setC(e.target.value); go(e.target.value); }}>
            <option value="">Choose a country</option>
            {COUNTRIES.map((o) => <option key={o.c} value={o.c}>{o.n}</option>)}
          </select>
          <button className="ghost" onClick={() => go()}>Go</button>
        </div>
        <div className="err" role="alert">{err}</div>
      </div>
    </>
  );
}
