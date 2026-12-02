// Top countries: where the Millennium Lights shine brightest, all time or in the last 24 hours,
// worked out from the published lights already on the map (no extra data is requested).
import { useEffect, useMemo, useRef, useState } from 'react';
import { CONFIG } from '../config';
import { useApp } from '../AppContext';
import { CopyLink } from '../components/CopyLink';
import { SheetHead } from '../components/Sheet';
import { track } from '../lib/analytics';
import { CENT, cname } from '../lib/countries';
import { makeCountriesImage, CountryRow } from '../lib/share';
import type { LightPoint } from '../lib/store';
import { copyText } from '../lib/toast';
import { fmt } from '../lib/util';

export type Period = 'all' | 'day';
export const flag = (c: string) => (/^[A-Z]{2}$/.test(c) ? String.fromCodePoint(...[...c].map((ch) => 0x1f1a5 + ch.charCodeAt(0))) : '');

export function topCountries(lights: LightPoint[], period: Period, n = 10): { rows: CountryRow[]; total: number; countries: number } {
  const since = period === 'day' ? Date.now() - 24 * 3600e3 : 0;
  const m = new Map<string, number>(); let total = 0;
  for (const L of lights) if (L.at >= since) { m.set(L.country, (m.get(L.country) || 0) + 1); total++; }
  const rows = [...m.entries()].map(([c, k]) => ({ code: c, name: cname(c), count: k }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, n);
  return { rows, total, countries: m.size };
}

export function CountriesPanel({ period: p0 = 'all' }: { period?: Period }) {
  const { lights, close, open, map } = useApp();
  const [period, setPeriod] = useState<Period>(p0);
  const { rows, total, countries } = useMemo(() => topCountries(lights, period), [lights, period]);
  const max = rows[0]?.count || 1;
  const go = (c: string) => { const ll = CENT[c]; if (!ll) return; close(); map.current?.flyTo(ll[0], ll[1], 3.2, false); };
  return (
    <>
      <SheetHead title="Where the Millennium Lights shine brightest" onClose={close} />
      <div className="sh-b">
        <div className="seg" role="radiogroup" aria-label="Period">
          <button role="radio" aria-checked={period === 'all'} onClick={() => setPeriod('all')}>All time</button>
          <button role="radio" aria-checked={period === 'day'} onClick={() => setPeriod('day')}>Last 24 hours</button>
        </div>
        {rows.length ? (
          <ol className="rank">
            {rows.map((r, i) => (
              <li key={r.code}>
                <button onClick={() => go(r.code)} aria-label={`${r.name}: ${fmt(r.count)} lightsticks. Show on the map.`}>
                  <span className="rk">{i + 1}</span>
                  <span className="fl" aria-hidden="true">{flag(r.code)}</span>
                  <span className="nm">{r.name}</span>
                  <span className="ct">{fmt(r.count)}</span>
                  <i className="rb" style={{ width: Math.max(3, (r.count / max) * 100) + '%' }} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
        ) : <p className="meta" style={{ margin: '16px 0' }}>No new lights in the last 24 hours yet.</p>}
        <p className="meta" style={{ margin: '4px 0 0' }}>{fmt(total)} lightsticks · {fmt(countries)} countries{period === 'day' ? ' in the last 24 hours' : ''}</p>
        <button className="primary" style={{ marginTop: 16 }} onClick={() => open({ kind: 'cshare', period })}>Share the ranking</button>
        <button className="link ms-share" onClick={() => open({ kind: 'form' })}>Add a light for your country</button>
      </div>
    </>
  );
}

export function CountriesSharePanel({ period }: { period: Period }) {
  const { lights, close } = useApp();
  const [story, setStory] = useState(false);
  const [url, setUrl] = useState('');
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const link = CONFIG.SITE;
  const data = useMemo(() => topCountries(lights, period), [lights, period]);
  const text = 'Where the Millennium Lights shine brightest 💙🤍 Light your lightstick for your country!';
  useEffect(() => {
    let live = true; setUrl('');
    makeCountriesImage(data.rows, data.total, data.countries, period === 'day', story).then((c) => { if (live) { canvas.current = c; setUrl(c.toDataURL('image/png')); } });
    return () => { live = false; };
  }, [data, story, period]);
  const name = `millennium-lights-top-countries${period === 'day' ? '-24h' : ''}${story ? '-story' : ''}.png`;
  const share = async () => {
    try {
      const blob: Blob | null = canvas.current ? await new Promise((r) => canvas.current!.toBlob(r, 'image/png')) : null;
      const f = blob && new File([blob], name, { type: 'image/png' });
      if (f && navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], text, url: link });
      else if (navigator.share) await navigator.share({ title: 'Millennium Lights', text, url: link });
      else throw 0;
      track('shared', { what: 'ranking', how: 'share-sheet' });
    } catch (e: any) { if (!(e && e.name === 'AbortError')) { copyText(link); track('shared', { what: 'ranking', how: 'copy-link' }); } }
  };
  const save = () => { if (!url) return; const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); track('shared', { what: 'ranking', how: 'save-image' }); };
  return (
    <>
      <SheetHead title="Share the ranking" onClose={close} />
      <div className="sh-b">
        <div style={{ minHeight: 200, display: 'grid', placeItems: 'center' }}>
          {url ? <img className="shot" alt="Top countries of the BSB Army on Millennium Lights" src={url} /> : <span className="meta">Preparing your image…</span>}
        </div>
        <div className="seg" role="radiogroup" aria-label="Image format">
          <button role="radio" aria-checked={!story} onClick={() => setStory(false)}>Square</button>
          <button role="radio" aria-checked={story} onClick={() => setStory(true)}>Stories</button>
        </div>
        <button className="primary" onClick={share}>Share</button>
        <div className="acts" style={{ marginTop: 8 }}><button className="ghost" onClick={save} disabled={!url}>{story ? 'Save Stories image' : 'Save square image'}</button></div>
        <CopyLink link={link} label="Copy link" />
      </div>
    </>
  );
}
