import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useApp } from '../AppContext';
import { LightStick } from '../components/LightStick';
import { SheetHead } from '../components/Sheet';
import { cname, COUNTRIES } from '../lib/countries';
import { Color, DET, mine, store } from '../lib/store';
import { toast } from '../lib/toast';
import { LS, rid } from '../lib/util';
import { placeFor, placeInCity } from '../lib/world';
import { CityHit, findCity, searchCities } from '../lib/geocode';

type Draft = { color: Color; name: string; country: string; city: string; since: string; msg: string; cityPos?: CityHit | null };
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const EMPTY: Draft = { color: 'blue', name: '', country: '', city: '', since: '', msg: '', cityPos: null };

export function FormPanel() {
  const { close, lit } = useApp();
  const [draft, setDraft] = useState<Draft>(() => ({ ...EMPTY, ...LS.get<Partial<Draft>>('ml_draft', {}) }));
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const [motionOK, setMotionOK] = useState(false);
  const opened = useRef(Date.now());
  const hp = useRef<HTMLInputElement>(null);
  const refs = { country: useRef<HTMLSelectElement>(null), since: useRef<HTMLInputElement>(null), msg: useRef<HTMLTextAreaElement>(null) };

  useEffect(() => { setMotionOK('DeviceMotionEvent' in window && matchMedia('(pointer:coarse)').matches); }, []);
  useEffect(() => { LS.set('ml_draft', draft); }, [draft]);
  const set = (k: keyof Draft) => (e: any) => setDraft((d) => ({ ...d, [k]: k === 'since' ? e.target.value.replace(/\D/g, '') : e.target.value, ...(k === 'country' ? { cityPos: null } : {}) }));
  const pickKey = (e: KeyboardEvent) => { if (/Arrow/.test(e.key)) { e.preventDefault(); setDraft((d) => ({ ...d, color: d.color === 'blue' ? 'white' : 'blue' })); } };

  const toggleShake = async (on: boolean) => {
    if (!on) return setShake(false);
    try {
      const DME: any = (window as any).DeviceMotionEvent;
      if (typeof DME?.requestPermission === 'function') { const r = await DME.requestPermission(); if (r !== 'granted') throw 0; }
      setShake(true);
    } catch { setShake(false); toast('Shake isn’t available here — tap to light instead.'); }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const yr = new Date().getFullYear(), msg = draft.msg.trim();
    const since = draft.since ? parseInt(draft.since, 10) : null;
    const er: Record<string, string> = {};
    if (!draft.country) er.country = 'Choose your country so your light can find its place.';
    if (since != null && (since < 1993 || since > yr)) er.since = `Fan since should be between 1993 and ${yr}.`;
    if (msg.length < 2) er.msg = 'Write a short message to light your stick.'; else if (msg.length > 500) er.msg = 'Keep it to 500 characters.';
    setErr(er);
    if (er.country || er.since || er.msg) { (er.country ? refs.country : er.since ? refs.since : refs.msg).current?.focus(); return; }
    // bot + rate protection on the device (the server repeats these checks)
    if (hp.current?.value || Date.now() - opened.current < 2500) { setErr({ all: 'Something went wrong. Please try again in a moment.' }); return; }
    const recent = LS.get<number[]>('ml_rate', []).filter((t) => Date.now() - t < 6e5);
    if (recent.length >= 3) { setErr({ all: 'You’ve lit several lightsticks just now — please wait a few minutes before lighting another.' }); return; }
    setBusy(true);
    const id = rid(10), token = rid(24);
    // place the light in the real city when we can find it, otherwise somewhere inside the country
    let city = draft.city.trim(), lon: number, lat: number;
    const hit = !city ? null : draft.cityPos && norm(draft.cityPos.name) === norm(city) ? draft.cityPos : await findCity(city, draft.country);
    if (hit) { city = hit.name; [lon, lat] = placeInCity(hit.lon, hit.lat, id); }
    else [lon, lat] = placeFor(draft.country, city, id);
    const doc = { id, color: draft.color, name: draft.name.trim().slice(0, 40), country: draft.country, city: city.slice(0, 60), since, msg: msg.slice(0, 500), at: Date.now(), lon: +lon.toFixed(3), lat: +lat.toFixed(3) };
    let status: string;
    try { status = await store.light(doc, token); }
    catch { setBusy(false); setErr({ all: 'Your lightstick could not be saved. Please try again.' }); return; }
    if (status === 'rate_limited') { setBusy(false); setErr({ all: 'Lots of lightsticks were lit from your connection just now — please wait a few minutes.' }); return; }
    const st = status === 'published' ? 'published' : 'pending';
    recent.push(Date.now()); LS.set('ml_rate', recent);
    mine.set([...mine.all(), { id, token, at: doc.at }]);
    if (st === 'published') DET.set(id, { ...doc, status: st });
    LS.set('ml_draft', { ...draft, msg: '' });
    lit({ id, color: doc.color, lon: doc.lon, lat: doc.lat, country: doc.country, at: doc.at, status: st }, shake);
  };

  const who = [draft.name.trim() || 'A BSB Army fan', [draft.city.trim(), draft.country ? cname(draft.country) : ''].filter(Boolean).join(', '), draft.since ? 'Fan since ' + draft.since : ''].filter(Boolean).join(' · ');
  return (
    <>
      <SheetHead title="Light your lightstick" onClose={close} />
      <div className="sh-b">
        <form noValidate className="form-grid" onSubmit={submit}>
          <div>
            <span className="lbl" id="cl">Choose your light</span>
            <div className="pick" role="radiogroup" aria-labelledby="cl" onKeyDown={pickKey}>
              {(['blue', 'white'] as Color[]).map((c) => (
                <button key={c} type="button" role="radio" aria-checked={draft.color === c} tabIndex={draft.color === c ? 0 : -1} onClick={() => setDraft((d) => ({ ...d, color: c }))}>
                  <LightStick color={c} />{c === 'blue' ? 'Millennium Blue' : 'White'}
                </button>
              ))}
            </div>
            <label className="lbl" htmlFor="fName">Name or fan nickname <em>(optional)</em></label>
            <input className="in" id="fName" maxLength={40} autoComplete="nickname" placeholder="Anonymous is lovely, too" value={draft.name} onChange={set('name')} />
            <label className="lbl" htmlFor="fCountry">Country</label>
            <select ref={refs.country} className="in" id="fCountry" required value={draft.country} onChange={set('country')} aria-invalid={!!err.country} aria-describedby="eC">
              <option value="">Choose a country</option>
              {COUNTRIES.map((o) => <option key={o.c} value={o.c}>{o.n}</option>)}
            </select>
            <div className="err" id="eC">{err.country}</div>
            <div className="row2">
              <div><label className="lbl" htmlFor="fCity">City <em>(optional)</em></label>
                <CityField value={draft.city} country={draft.country}
                  onType={(v) => setDraft((d) => ({ ...d, city: v, cityPos: d.cityPos && norm(d.cityPos.name) === norm(v) ? d.cityPos : null }))}
                  onPick={(h) => setDraft((d) => ({ ...d, city: h.name, cityPos: h }))} />
              </div>
              <div><label className="lbl" htmlFor="fSince">Fan since <em>(optional)</em></label><input ref={refs.since} className="in" id="fSince" inputMode="numeric" maxLength={4} placeholder="1996" value={draft.since} onChange={set('since')} aria-describedby="eS" /></div>
            </div>
            <div className="err" id="eS">{err.since}</div>
            {draft.city.trim() && !draft.country ? <div className="hint">Choose your country to find your city on the map.</div> : null}
            <label className="lbl" htmlFor="fMsg">Personal message</label>
            <textarea ref={refs.msg} className="in" id="fMsg" maxLength={500} placeholder="A favorite memory, a message for the Boys, or what being part of the BSB Army means to you…" value={draft.msg} onChange={set('msg')} aria-describedby="eM" />
            <div className="count">{draft.msg.length}/500</div>
            <div className="err" id="eM">{err.msg}</div>
            <input ref={hp} className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" />
          </div>
          <div>
            <div className="prev" aria-live="polite">
              <div className="lbl" style={{ marginTop: 0 }}>Your preview</div>
              <LightStick color={draft.color} />
              <q style={{ opacity: draft.msg.trim() ? 1 : .55 }}>{draft.msg.trim() || 'Your message will glow here.'}</q>
              <div className="who">{who}</div>
            </div>
            {motionOK ? (
              <label className="toggle"><input type="checkbox" checked={shake} onChange={(e) => toggleShake(e.target.checked)} /> Shake your phone to light it <em style={{ fontStyle: 'normal', opacity: .7 }}>(optional)</em></label>
            ) : null}
            <button className="primary go" type="submit" disabled={busy}>{busy ? 'Lighting…' : 'Light my lightstick'}</button>
            <div className="err" role="alert" style={{ textAlign: 'center' }}>{err.all}</div>
            <p className="note">No account needed. Messages are checked against our community guidelines.</p>
          </div>
        </form>
      </div>
    </>
  );
}

/** City input with suggestions from OpenStreetMap, limited to the chosen country. */
function CityField({ value, country, onType, onPick }: { value: string; country: string; onType: (v: string) => void; onPick: (h: CityHit) => void }) {
  const [hits, setHits] = useState<CityHit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [state, setState] = useState<'idle' | 'loading' | 'none' | 'error'>('idle');
  const [typed, setTyped] = useState(false);
  useEffect(() => {
    if (!typed) return;
    const q = value.trim();
    if (q.length < 2 || !country) { setHits([]); setState('idle'); return; }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setState('loading');
      try { const h = await searchCities(q, country, ctl.signal); setHits(h); setActive(-1); setState(h.length ? 'idle' : 'none'); setOpen(true); }
      catch { if (!ctl.signal.aborted) setState('error'); }
    }, 280);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [value, country, typed]);
  const pick = (h: CityHit) => { onPick(h); setOpen(false); setTyped(false); setHits([]); };
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open || !hits.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % hits.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a <= 0 ? hits.length - 1 : a - 1)); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(hits[active]); }
    else if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); }
  };
  const showList = open && hits.length > 0;
  return (
    <div className="cityf">
      <input className="in" id="fCity" maxLength={60} autoComplete="off" placeholder="Your city" value={value}
        role="combobox" aria-autocomplete="list" aria-expanded={showList} aria-controls="cityList"
        aria-activedescendant={showList && active >= 0 ? 'city-' + active : undefined}
        onChange={(e) => { setTyped(true); setOpen(true); onType(e.target.value); }}
        onKeyDown={key} onBlur={() => setTimeout(() => setOpen(false), 150)} onFocus={() => { if (hits.length) setOpen(true); }} />
      {showList ? (
        <ul className="sugg" id="cityList" role="listbox">
          {hits.map((h, i) => (
            <li key={h.name + h.region + i} id={'city-' + i} role="option" aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); pick(h); }}>
              {h.name}{h.region && h.region !== h.name ? <small>{h.region}</small> : null}
            </li>
          ))}
          <li className="attr" aria-hidden="true">City search © OpenStreetMap contributors</li>
        </ul>
      ) : null}
      {state === 'none' && value.trim().length >= 2 ? <div className="hint">We couldn’t find that city. Your light will shine elsewhere in your country.</div> : null}
    </div>
  );
}
