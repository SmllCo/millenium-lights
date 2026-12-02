// Edit my lightstick: name, city and message, with the private key saved on this device.
// Country and color stay as they were lit. The server applies the same rules as lighting.
import { FormEvent, useEffect, useRef, useState } from 'react';
import { useApp } from '../AppContext';
import { LightStick } from '../components/LightStick';
import { SheetHead } from '../components/Sheet';
import { track } from '../lib/analytics';
import { cname } from '../lib/countries';
import { CityHit, lookupCity } from '../lib/geocode';
import { DET, details, isDetail, LightDetail, mine, store } from '../lib/store';
import { toast } from '../lib/toast';
import { placeInCity } from '../lib/world';
import { CityField } from './FormPanel';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function EditPanel({ id }: { id: string }) {
  const { close, openLight, forget, upsert, points } = useApp();
  const token = mine.all().find((m) => m.id === id)?.token;
  const [d, setD] = useState<LightDetail | null | 'missing'>(null);
  const [name, setName] = useState(''), [city, setCity] = useState(''), [msg, setMsg] = useState('');
  const [cityPos, setCityPos] = useState<CityHit | null>(null);
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const refs = { name: useRef<HTMLInputElement>(null), city: useRef<HTMLInputElement>(null), msg: useRef<HTMLTextAreaElement>(null) };

  useEffect(() => {
    DET.delete(id);   // always edit the latest version
    details(id).then((x) => { if (isDetail(x)) { setD(x); setName(x.name); setCity(x.city); setMsg(x.msg); } else setD('missing'); }).catch(() => setD('missing'));
  }, [id]);

  if (!token) return (<><SheetHead title="Edit my lightstick" onClose={close} /><div className="sh-b"><p className="prose" style={{ margin: 0, color: '#c9d5ea' }}>This lightstick can only be edited from the device where it was lit.</p></div></>);
  if (d === 'missing') return (<><SheetHead title="Edit my lightstick" onClose={close} /><div className="sh-b"><p className="prose" style={{ margin: 0, color: '#c9d5ea' }}>This lightstick isn’t on the map right now, so it can’t be edited.</p></div></>);
  if (!d) return (<><SheetHead title="Edit my lightstick" onClose={close} /><div className="sh-b"><p className="meta">One moment…</p></div></>);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim(), c = city.trim(), m = msg.trim(), er: Record<string, string> = {};
    if (!n) er.name = 'Add your name or fan nickname.';
    if (!c) er.city = 'Add your city.';
    if (m.length < 2) er.msg = 'Write a short message.'; else if (m.length > 500) er.msg = 'Keep it to 500 characters.';
    setErr(er);
    const first = (['name', 'city', 'msg'] as const).find((k) => er[k]); if (first) { refs[first].current?.focus(); return; }
    if (n === d.name && c === d.city && m === d.msg) { close(); return; }
    setBusy(true);
    // same city: keep the position; new city: place it in the real city (never a guessed spot)
    let lon = d.lon, lat = d.lat, cityName = c;
    if (norm(c) !== norm(d.city)) {
      const hit = cityPos && norm(cityPos.name) === norm(c) ? cityPos : await lookupCity(c, d.country);
      if (hit === 'none') { setBusy(false); setErr({ city: `We couldn’t find “${c}” in ${cname(d.country)}. Check the spelling or choose a nearby city.` }); refs.city.current?.focus(); return; }
      if (hit === 'error') { setBusy(false); setErr({ city: 'We couldn’t look up your city just now. Please try again in a minute — or pick it from the suggestions.' }); return; }
      cityName = hit.name; [lon, lat] = placeInCity(hit.lon, hit.lat, id);
    }
    let r: string;
    try { r = await store.edit(id, token, { name: n, city: cityName, msg: m, lon, lat }); }
    catch { setBusy(false); setErr({ all: 'Your changes could not be saved. Please try again.' }); return; }
    setBusy(false);
    const problems: Record<string, string> = {
      duplicate: 'This exact message is already shining on the map. Make yours a little more personal!',
      invalid: 'Please check your name, city and message.',
      too_many: 'This lightstick has been edited many times already. Contact us if you need another change.',
      hidden: 'This lightstick isn’t shown on the map, so it can’t be edited.',
      not_found: 'This device can’t edit that lightstick.',
    };
    if (problems[r]) { setErr({ all: problems[r] }); return; }
    track('lightstick-edited', { status: r });
    const upd: LightDetail = { ...d, name: n, city: cityName, msg: m, lon: +lon.toFixed(4), lat: +lat.toFixed(4), status: r };
    if (r === 'published') {
      DET.set(id, upd);
      const P = points.get(id) || d; const L = { ...P, lon: upd.lon, lat: upd.lat };
      upsert(L); toast('Your lightstick was updated.'); openLight(L, { mine: true });
    } else {
      DET.delete(id); forget(id); close();
      toast('Thanks! Your changes will appear once they’re approved.');
    }
  };

  return (
    <>
      <SheetHead title="Edit my lightstick" onClose={close} />
      <div className="sh-b">
        <form noValidate onSubmit={save}>
          <div className="ld" style={{ marginBottom: 6 }}><LightStick color={d.color} /><div><div className="meta">{cname(d.country)} · {d.color === 'white' ? 'White' : 'Millennium Blue'}</div><div className="meta">Country and color stay as you lit them.</div></div></div>
          <label className="lbl" htmlFor="eName">Name or fan nickname</label>
          <input ref={refs.name} className="in" id="eName" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!err.name} aria-describedby="eeN" />
          <div className="err" id="eeN">{err.name}</div>
          <label className="lbl" htmlFor="fCity">City</label>
          <CityField inputRef={refs.city} invalid={!!err.city} value={city} country={d.country}
            onType={(v) => { setCity(v); if (cityPos && norm(cityPos.name) !== norm(v)) setCityPos(null); }}
            onPick={(h) => { setCity(h.name); setCityPos(h); }} />
          <div className="err" id="eCity">{err.city}</div>
          <label className="lbl" htmlFor="eMsg">Personal message</label>
          <textarea ref={refs.msg} className="in" id="eMsg" maxLength={500} value={msg} onChange={(e) => setMsg(e.target.value)} aria-invalid={!!err.msg} aria-describedby="eeM" />
          <div className="count">{msg.length}/500</div>
          <div className="err" id="eeM">{err.msg}</div>
          <button className="primary" type="submit" disabled={busy} style={{ marginTop: 12 }}>{busy ? 'Saving…' : 'Save changes'}</button>
          <div className="err" role="alert" style={{ textAlign: 'center' }}>{err.all}</div>
          <p className="note">Changes are checked against our community guidelines, just like new lightsticks.</p>
        </form>
      </div>
    </>
  );
}
