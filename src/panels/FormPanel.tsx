import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { track } from '../lib/analytics';
import { useApp } from '../AppContext';
import { LightStick } from '../components/LightStick';
import { SheetHead } from '../components/Sheet';
import { cname, COUNTRIES } from '../lib/countries';
import { deviceId } from '../lib/device';
import { mountTurnstile, turnstileOn } from '../lib/turnstile';
import { Color, DET, mine, store } from '../lib/store';
import { toast } from '../lib/toast';
import { LS, rid } from '../lib/util';
import { loadWorld, placeInCity } from '../lib/world';
import { CityHit, lookupCity, searchCities } from '../lib/geocode';

type Draft = { color: Color; name: string; country: string; city: string; since: string; msg: string; cityPos?: CityHit | null };
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const EMPTY: Draft = { color: 'blue', name: '', country: '', city: '', since: '', msg: '', cityPos: null };

/** One lightstick per fan: if this device already lit one that is still on the map (or awaiting approval), say so. */
export function FormPanel() {
  const { close, open } = useApp();
  const [gate, setGate] = useState<'checking' | 'open' | 'lit'>('checking');
  useEffect(() => {
    const own = mine.all();
    if (!own.length) { setGate('open'); return; }
    store.byIds(own.map((m) => m.id))
      .then((a) => setGate(a.some((d) => d.status === 'published' || d.status === 'pending') ? 'lit' : 'open'))
      .catch(() => setGate('open'));   // offline: the server still enforces the rule
  }, []);
  if (gate === 'checking') return (<><SheetHead title="Light your lightstick" onClose={close} /><div className="sh-b"><p className="meta">One moment…</p></div></>);
  if (gate === 'lit') return <AlreadyLit onFind={() => open({ kind: 'find' })} onClose={close} />;
  return <LightForm />;
}

function AlreadyLit({ onFind, onClose }: { onFind: () => void; onClose: () => void }) {
  return (
    <>
      <SheetHead title="You’ve already lit your lightstick" onClose={onClose} />
      <div className="sh-b">
        <p className="prose" style={{ margin: '0 0 16px', color: '#c9d5ea' }}>Each fan lights one lightstick, and yours is already part of the world. Find it, share it, and invite other fans to add theirs.</p>
        <button className="primary" onClick={onFind}>Find my lightstick</button>
      </div>
    </>
  );
}

function LightForm() {
  const { close, lit } = useApp();
  const [draft, setDraft] = useState<Draft>(() => ({ ...EMPTY, ...LS.get<Partial<Draft>>('ml_draft', {}) }));
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const [motionOK, setMotionOK] = useState(false);
  const opened = useRef(Date.now());
  const hp = useRef<HTMLInputElement>(null);
  const refs = { name: useRef<HTMLInputElement>(null), country: useRef<HTMLSelectElement>(null), city: useRef<HTMLInputElement>(null), since: useRef<HTMLInputElement>(null), msg: useRef<HTMLTextAreaElement>(null) };
  const tsBox = useRef<HTMLDivElement>(null);
  const bot = useRef<{ token: () => string; reset: () => void } | null>(null);
  useEffect(() => { if (turnstileOn()) mountTurnstile(tsBox.current).then((t) => { bot.current = t; }); }, []);

  useEffect(() => { loadWorld(); }, []);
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
    const yr = new Date().getFullYear(), msg = draft.msg.trim(), name = draft.name.trim();
    const since = draft.since ? parseInt(draft.since, 10) : null;
    const er: Record<string, string> = {};
    if (!name) er.name = 'Add your name or fan nickname.';
    if (!draft.country) er.country = 'Choose your country so your light can find its place.';
    if (!draft.city.trim()) er.city = 'Add your city.';
    if (since == null) er.since = 'Tell us since when you’ve been a fan.';
    else if (since < 1993 || since > yr) er.since = `Fan since should be between 1993 and ${yr}.`;
    if (msg.length < 2) er.msg = 'Write a short message to light your stick.'; else if (msg.length > 500) er.msg = 'Keep it to 500 characters.';
    setErr(er);
    const first = (['name', 'country', 'city', 'since', 'msg'] as const).find((k) => er[k]);
    if (first) { refs[first].current?.focus(); return; }
    // quick bot checks in the browser (the server repeats the real ones)
    if (hp.current?.value || Date.now() - opened.current < 2500) { setErr({ all: 'Something went wrong. Please try again in a moment.' }); return; }
    if (turnstileOn() && !bot.current?.token()) { setErr({ all: 'Just a second — we’re checking you’re not a robot. Try again in a moment.' }); return; }
    setBusy(true);
    const id = rid(10), token = rid(24);
    // place the light in the real city; if no city source answers, ask to retry rather than guess a spot
    let city = draft.city.trim(), lon: number, lat: number;
    const hit = draft.cityPos && norm(draft.cityPos.name) === norm(city) ? draft.cityPos : await lookupCity(city, draft.country);
    if (hit === 'none') { setBusy(false); setErr({ city: `We couldn’t find “${city}” in ${cname(draft.country)}. Check the spelling or choose a nearby city.` }); refs.city.current?.focus(); return; }
    if (hit !== 'error') { city = hit.name; [lon, lat] = placeInCity(hit.lon, hit.lat, id); }
    else { track('city-search-down'); setBusy(false); setErr({ city: 'We couldn’t look up your city just now. Please try again in a minute — or pick it from the suggestions.' }); refs.city.current?.focus(); return; }
    const doc = { id, color: draft.color, name: name.slice(0, 40), country: draft.country, city: city.slice(0, 60), since, msg: msg.slice(0, 500), at: Date.now(), lon: +lon.toFixed(4), lat: +lat.toFixed(4) };
    let status: string;
    try { status = await store.light(doc, token, deviceId(), bot.current?.token() || ''); }
    catch { setBusy(false); bot.current?.reset(); setErr({ all: 'Your lightstick could not be saved. Please try again.' }); return; }
    const problems: Record<string, string> = {
      already_lit: 'This device has already lit a lightstick. Each fan lights one — find yours with “Find my lightstick”.',
      rate_limited: 'Several lightsticks were already lit from your connection today. Please try again tomorrow.',
      duplicate: 'This exact message is already shining on the map. Make yours a little more personal!',
      similar: `A very similar lightstick is already shining in ${city}. If it’s yours, find it with “Find my lightstick”. If not, make your message a little more personal!`,
      bot_check: 'We couldn’t confirm you’re not a robot. Please try again.',
    };
    if (problems[status]) { track('lightstick-blocked', { reason: status }); setBusy(false); bot.current?.reset(); setErr({ all: problems[status] }); return; }
    const st = status === 'published' ? 'published' : 'pending';
    track('lightstick-lit', { color: doc.color, country: doc.country });
    mine.set([...mine.all(), { id, token, at: doc.at }]);
    if (st === 'published') DET.set(id, { ...doc, status: st });
    LS.set('ml_draft', { ...draft, msg: '' });
    lit({ id, color: doc.color, lon: doc.lon, lat: doc.lat, country: doc.country, at: doc.at, status: st }, shake);
  };

  const who = [draft.name.trim() || 'Your name', [draft.city.trim(), draft.country ? cname(draft.country) : ''].filter(Boolean).join(', '), draft.since ? 'Fan since ' + draft.since : ''].filter(Boolean).join(' · ');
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
            <label className="lbl" htmlFor="fName">Name or fan nickname</label>
            <input ref={refs.name} className="in" id="fName" maxLength={40} autoComplete="nickname" required placeholder="Your name or fan nickname" value={draft.name} onChange={set('name')} aria-invalid={!!err.name} aria-describedby="eN" />
            <div className="err" id="eN">{err.name}</div>
            <label className="lbl" htmlFor="fCountry">Country</label>
            <select ref={refs.country} className="in" id="fCountry" required value={draft.country} onChange={set('country')} aria-invalid={!!err.country} aria-describedby="eC">
              <option value="">Choose a country</option>
              {COUNTRIES.map((o) => <option key={o.c} value={o.c}>{o.n}</option>)}
            </select>
            <div className="err" id="eC">{err.country}</div>
            <div className="row2">
              <div><label className="lbl" htmlFor="fCity">City</label>
                <CityField inputRef={refs.city} invalid={!!err.city} value={draft.city} country={draft.country}
                  onType={(v) => setDraft((d) => ({ ...d, city: v, cityPos: d.cityPos && norm(d.cityPos.name) === norm(v) ? d.cityPos : null }))}
                  onPick={(h) => setDraft((d) => ({ ...d, city: h.name, cityPos: h }))} />
              </div>
              <div><label className="lbl" htmlFor="fSince">Fan since</label><input ref={refs.since} className="in" id="fSince" inputMode="numeric" maxLength={4} required placeholder="1996" value={draft.since} onChange={set('since')} aria-invalid={!!err.since} aria-describedby="eS" /></div>
            </div>
            <div className="err" id="eCity">{err.city}</div>
            <div className="err" id="eS">{err.since}</div>
            {draft.city.trim() && !draft.country ? <div className="hint">Choose your country to find your city on the map.</div> : null}
            <label className="lbl" htmlFor="fMsg">Personal message</label>
            <textarea ref={refs.msg} className="in" id="fMsg" maxLength={500} required aria-invalid={!!err.msg} placeholder="A favorite memory, a message for the Boys, or what being part of the BSB Army means to you…" value={draft.msg} onChange={set('msg')} aria-describedby="eM" />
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
            <div ref={tsBox} className="ts" />
            <button className="primary go" type="submit" disabled={busy}>{busy ? 'Lighting…' : 'Light my lightstick'}</button>
            <div className="err" role="alert" style={{ textAlign: 'center' }}>{err.all}</div>
            <p className="note">No account needed. One lightstick per fan. Messages are checked against our community guidelines.</p>
          </div>
        </form>
      </div>
    </>
  );
}

/** City input with suggestions (OpenStreetMap, GeoNames as backup), limited to the chosen country. */
export function CityField({ value, country, onType, onPick, inputRef, invalid }: { value: string; country: string; onType: (v: string) => void; onPick: (h: CityHit) => void; inputRef?: any; invalid?: boolean }) {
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
      <input ref={inputRef} className="in" id="fCity" maxLength={60} autoComplete="off" required placeholder="Your city" value={value} aria-invalid={invalid} aria-describedby="eCity"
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
          <li className="attr" aria-hidden="true">City search © OpenStreetMap contributors · GeoNames</li>
        </ul>
      ) : null}
      {state === 'none' && value.trim().length >= 2 ? <div className="hint">No matching city found in this country yet — check the spelling.</div> : null}
    </div>
  );
}
