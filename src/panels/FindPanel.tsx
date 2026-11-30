import { FormEvent, useEffect, useState } from 'react';
import { BLUE, WHITE } from '../config';
import { useApp } from '../AppContext';
import { SheetHead } from '../components/Sheet';
import { DET, isDetail, LightDetail, mine, StatusOnly, store } from '../lib/store';
import { toast } from '../lib/toast';

function OpenSaved() {
  const { points, openLight } = useApp();
  const [v, setV] = useState(''), [err, setErr] = useState('');
  const go = async (e: FormEvent) => {
    e.preventDefault();
    const m = v.trim().match(/light[-/]([a-z0-9]{6,16})/i) || v.trim().match(/^([a-z0-9]{6,16})$/i);
    if (!m) return setErr('That doesn’t look like a lightstick link.');
    const id = m[1].toLowerCase();
    let d: LightDetail | StatusOnly | undefined;
    try { [d] = await store.byIds([id]); } catch { return setErr('Couldn’t reach the world right now — try again in a moment.'); }
    if (!d) return setErr('We couldn’t find that lightstick.');
    if (!mine.all().some((x) => x.id === id)) mine.set([...mine.all(), { id, at: Date.now() }]);
    if (d.status === 'pending') return setErr('This lightstick is awaiting approval before joining the world map.');
    if (!isDetail(d)) return setErr('This lightstick isn’t shown on the map.');
    DET.set(id, d); openLight(points.get(id) || d, { mine: true });
  };
  return (
    <>
      <span className="lbl">Open a saved lightstick link</span>
      <form className="copy" onSubmit={go}>
        <input className="in" placeholder="Paste your link or light code" aria-label="Saved lightstick link" value={v} onChange={(e) => setV(e.target.value)} />
        <button className="ghost" type="submit">Open</button>
      </form>
      <div className="err" role="alert">{err}</div>
    </>
  );
}

export function FindPanel() {
  const { close, open, points, openLight, forget } = useApp();
  const [list] = useState(() => mine.all());
  const [st, setSt] = useState<Map<string, LightDetail | StatusOnly> | null | 'err'>(null);
  const [sure, setSure] = useState('');
  const [, bump] = useState(0);

  useEffect(() => {
    if (!list.length) return;
    store.byIds(list.map((m) => m.id)).then((a) => {
      const m = new Map(a.map((d) => [d.id, d])); a.forEach((d) => { if (isDetail(d)) DET.set(d.id, d); });
      if (list.length === 1) { const d = m.get(list[0].id); if (isDetail(d)) return openLight(points.get(d.id) || d, { mine: true }); }
      setSt(m);
    }).catch(() => setSt('err'));
  }, []);  // eslint-disable-line

  if (!list.length) return (
    <>
      <SheetHead title="Haven’t lit your lightstick yet?" onClose={close} />
      <div className="sh-b">
        <p className="prose" style={{ margin: '0 0 16px', color: '#c9d5ea' }}>Join the BSB Army and add your light to the world.</p>
        <button className="primary" onClick={() => open({ kind: 'form' })}>Light your lightstick</button>
        <OpenSaved />
      </div>
    </>
  );
  const remove = async (id: string, token?: string) => {
    if (sure !== id) return setSure(id);
    try {
      if (!token || !(await store.remove(id, token))) return toast('This device can’t remove that lightstick.');
      mine.set(mine.all().filter((x) => x.id !== id)); forget(id); toast('Your lightstick was removed.'); bump((x) => x + 1); open({ kind: 'find' });
    } catch { toast('Could not remove it right now.'); }
  };
  const status = (id: string) => (st === 'err' ? 'unknown' : st === null ? 'loading' : st.get(id)?.status || 'missing');
  const label: Record<string, string> = { published: 'On the map', pending: 'Awaiting approval', hidden: 'Not shown', unknown: 'Offline', loading: 'Loading…', missing: 'Not found' };
  return (
    <>
      <SheetHead title="My lightsticks" onClose={close} />
      <div className="sh-b">
        <div className="list">
          {list.slice().reverse().map((m) => {
            const d = st && st !== 'err' ? st.get(m.id) : undefined, s = status(m.id);
            const txt = (isDetail(d) && d.msg) || DET.get(m.id)?.msg || 'Lightstick ' + m.id;
            const color = isDetail(d) ? d.color : 'blue';
            return (
              <div key={m.id} className="item" style={{ cursor: 'default' }}>
                <i className="dot" style={{ ['--c' as any]: color === 'white' ? WHITE : BLUE }} />
                <span>{txt}</span><span className="pill">{label[s]}</span>
                {s === 'published' && isDetail(d) ? <button className="ghost" style={{ flex: 'none', height: 34, padding: '0 12px' }} onClick={() => openLight(points.get(m.id) || d, { mine: true })}>Find</button> : null}
              </div>
            );
          })}
        </div>
        <OpenSaved />
        <details>
          <summary>Remove one of my lightsticks</summary>
          <p>Removal uses a private key kept on this device; it is never part of your public link.</p>
          <div className="list">
            {list.filter((m) => m.token && st && st !== 'err' && st.get(m.id)).map((m) => {
              const d = (st as Map<string, any>).get(m.id);
              return <button key={m.id} className="item" onClick={() => remove(m.id, m.token)}><span>{d?.msg || 'Lightstick ' + m.id}</span><small>{sure === m.id ? 'Tap again to remove' : 'Remove'}</small></button>;
            })}
          </div>
        </details>
      </div>
    </>
  );
}
