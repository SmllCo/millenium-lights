import { CONFIG } from './config';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppCtx, Ctx, NewDoc, Panel } from './AppContext';
import { AboutContent } from './components/AboutContent';
import { Ceremony, CeremonyDoc } from './components/Ceremony';
import { InfoIcon, LocateIcon, ShareIcon, RankIcon } from './components/Icons';
import { LightingMenu } from './components/LightingMenu';
import { Sheet } from './components/Sheet';
import { Toast } from './components/Toast';
import { MapApi, WorldMap } from './components/WorldMap';
import { MilestoneWave } from './components/MilestoneWave';
import { Santa } from './components/Santa';
import { achieved, dueCelebration, Due, markSeen, milestoneFor, milestoneFromUrl, refreshMilestones, seen } from './lib/milestones';
import { fmt, LS, reducedMotion, shownAt } from './lib/util';
import { Mode, resolveMode } from './lib/palette';
import { lightIdFromUrl, syncRoute } from './lib/route';
import { DET, LightPoint, mine, store } from './lib/store';
import { toast } from './lib/toast';
import { startAnalytics, track } from './lib/analytics';
import { PanelView, panelMeta } from './panels';

// Which sheets count as an event in the visit stats (opening a lightstick counts too, as "light-viewed").
const TRACKED: Partial<Record<Panel['kind'], string>> = {
  form: 'form-opened', explore: 'explore-opened', find: 'find-opened', stats: 'stats-opened',
  share: 'share-opened', contact: 'contact-opened', countries: 'countries-opened', light: 'light-viewed', group: 'group-viewed',
};

export default function App({ initialPath = '/' }: { initialPath?: string }) {
  const startAbout = initialPath === '/about';
  const [panel, setPanel] = useState<Panel | null>(startAbout ? { kind: 'about' } : null);
  const [open, setOpen] = useState(startAbout);
  const [panelKey, setPanelKey] = useState(0);
  const [points, setPoints] = useState<Map<string, LightPoint>>(new Map());
  const [loaded, setLoaded] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<LightPoint | null>(null);
  const [mode, setMode] = useState<Mode>('now');
  const [, setClock] = useState(0);
  const [local, setLocal] = useState(false);
  const [note, setNote] = useState('');
  const [cer, setCer] = useState<{ doc: CeremonyDoc; shake: boolean } | null>(null);
  const map = useRef<MapApi | null>(null);
  const routed = useRef('');
  const synced = useRef(startAbout);

  // ---- milestone celebrations ----
  const [wave, setWave] = useState(0);
  const celebrating = useRef<Due>(null);           // the celebration currently playing
  const explicit = useRef<Due>(null);              // asked for directly: a /milestone/<n> link or the contributor's own moment
  const busy = useRef({ open: startAbout, cer: false, loaded: false });

  const lights = useMemo(() => [...points.values()].filter((l) => !hidden.has(l.id) && Number.isFinite(l.lon) && Number.isFinite(l.lat)), [points, hidden]);
  const countries = useMemo(() => new Set(lights.map((l) => l.country)).size, [lights]);

  const show = useCallback((p: Panel) => {
    if (TRACKED[p.kind]) track(TRACKED[p.kind]);
    setPanel(p); setOpen(true); setPanelKey((k) => k + 1);
  }, []);
  useEffect(() => { startAnalytics(); }, []);
  const close = useCallback(() => {
    setOpen(false); setSelected(null);
    map.current?.ease(false);
  }, []);

  const openLight: Ctx['openLight'] = useCallback((L, opts = {}) => {
    setSelected(L);
    show({ kind: 'light', light: L, mine: opts.mine });
    // fly close enough that this light is on its own, not hidden inside a cluster (e.g. 42 lights in Quito)
    if (opts.fly !== false && map.current) { const [lon, lat] = shownAt(L); map.current.flyTo(lon, lat, Math.min(15, Math.max(map.current.zoom(), 9, map.current.soloZoom(L))), true); }
  }, [show]);

  const discover = useCallback((exclude?: string) => {
    const pool = lights.filter((l) => l.id !== exclude);
    if (!pool.length) { if (!lights.length) show({ kind: 'explore' }); else toast('This is the only light so far — invite a friend!'); return; }
    openLight(pool[(Math.random() * pool.length) | 0]);
  }, [lights, openLight, show]);

  const lastFull = useRef(0);
  const refresh = useCallback(async (first = false) => {
    // The full list on arrival and every 10 minutes (also brings removals); in between, only what's new.
    const full = first || Date.now() - lastFull.current > 10 * 60_000;
    try {
      if (full) {   // the cached list can be a few minutes old: top it up with the recent ones
        const [pts, add] = await Promise.all([store.points(), store.recentPoints().catch(() => [])]);
        lastFull.current = Date.now(); setPoints(new Map([...pts, ...add].map((p) => [p.id, p]))); setLoaded(true);
      }
      else { const add = await store.recentPoints(); if (add.length) setPoints((m) => { const n = new Map(m); for (const p of add) n.set(p.id, p); return n; }); }
    }
    catch { if (first) toast('Live lights are unavailable right now.'); }
    try { await refreshMilestones(); } catch { /* celebrations are optional */ }
    if (first) {   // a shared /milestone/<n> link opens that milestone, even after its 48 hours
      const t = milestoneFromUrl();
      if (t) { if (achieved().some((m) => m.threshold === t)) explicit.current = { threshold: t, link: true }; else try { history.replaceState(null, '', '/' + location.search); } catch { /* ignore */ } }
    }
    maybeCelebrate();
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Starts a celebration only when nothing else is going on: no open panel (the form, a fan's message,
   * contact, share…), no lighting ceremony, and the map is ready. Otherwise it waits and is tried again
   * as soon as the visitor closes what they were doing.
   */
  const maybeCelebrate = useCallback(() => {
    const b = busy.current;
    if (celebrating.current || b.open || b.cer || !b.loaded) return;
    const due = explicit.current || dueCelebration(); if (!due) return;
    if (!map.current?.isReady()) { setTimeout(maybeCelebrate, 700); return; }
    celebrating.current = due;
    setWave((w) => w + 1);
  }, []);
  const onWaveDone = useCallback(() => {
    const due = celebrating.current; celebrating.current = null;
    if (!due) return;
    if (busy.current.open || busy.current.cer) return;   // something opened meanwhile: celebrate again later
    explicit.current = null;
    if (due.mine) {
      markSeen(due.threshold, true);
      track('milestone-shown', { threshold: due.threshold, who: 'contributor' });
      show({ kind: 'milestone-mine', t: due.threshold, id: due.mine });
    } else {
      markSeen(due.threshold);
      track('milestone-shown', { threshold: due.threshold, who: 'everyone' });
      show({ kind: 'milestone', t: due.threshold, link: due.link });
    }
  }, [show]);
  useEffect(() => { busy.current = { open, cer: !!cer, loaded }; if (!open && !cer && loaded) maybeCelebrate(); }, [open, cer, loaded, maybeCelebrate]);

  // start-up: preferences, data, country shapes
  useEffect(() => {
    setMode(LS.get<Mode>('ml_mode', 'now'));
    let t: any;
    store.init().then((isLocal) => { setLocal(isLocal); refresh(true); if (!isLocal) t = setInterval(() => { if (!document.hidden) refresh(); }, 90000); });
    const c = setInterval(() => setClock((x) => x + 1), 60000);   // "Now" lighting follows the clock
    return () => { clearInterval(t); clearInterval(c); };
  }, [refresh]);

  // address bar + title follow the open panel (after the first render)
  // (untouched until something has been opened, so an incoming /light/<id> link survives until the data arrives)
  useEffect(() => { if (open) synced.current = true; if (synced.current) syncRoute(open, panel); }, [open, panel]);

  // opening a /light/<id> link (and old #light- links)
  const route = useCallback(async () => {
    const id = lightIdFromUrl(); if (!id || !loaded || routed.current === id) return;
    routed.current = id;
    const L = points.get(id);
    if (L) return openLight(L);
    let d: any = null; try { [d] = await store.byIds([id]); } catch { /* offline */ }
    show(d && d.status === 'pending' ? { kind: 'awaiting', id } : { kind: 'unavailable', id });
  }, [loaded, points, openLight, show]);
  useEffect(() => { route(); }, [loaded]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onPop = () => { if (location.pathname === '/about') show({ kind: 'about' }); else { routed.current = ''; if (lightIdFromUrl()) route(); else setOpen(false); } };
    addEventListener('popstate', onPop); addEventListener('hashchange', onPop);
    return () => { removeEventListener('popstate', onPop); removeEventListener('hashchange', onPop); };
  }, [route, show]);

  // Escape closes the panel
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.pop.open')) close(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [close]);

  const ctx: Ctx = {
    lights, points, local, open: show, close, openLight, discover, map,
    lit(doc: NewDoc, shake: boolean) {
      if (doc.status === 'published') {
        setHidden((h) => new Set(h).add(doc.id));
        setPoints((p) => new Map(p).set(doc.id, { id: doc.id, color: doc.color as any, lon: doc.lon, lat: doc.lat, country: doc.country, at: doc.at }));
      }
      setOpen(false);
      setCer({ doc, shake });
    },
    upsert(L: LightPoint) { setPoints((p) => new Map(p).set(L.id, L)); },
    forget(id: string) { setPoints((p) => { const n = new Map(p); n.delete(id); return n; }); DET.delete(id); },
  };

  const onCeremonyDone = async (doc: CeremonyDoc) => {
    if (doc.status === 'published') {
      // Did this lightstick just reach a milestone? Then their special card replaces the usual one.
      let hit: { threshold: number; id: string } | undefined;
      try {
        const own = mine.all().filter((m) => m.id === doc.id);
        const r = await Promise.race([store.myMilestones(own), new Promise<{ threshold: number; id: string }[]>((ok) => setTimeout(() => ok([]), 2500))]);
        hit = r.find((m) => m.id === doc.id && !seen.contributor(m.threshold));
      } catch { /* fall back to the usual card */ }
      if (hit) {
        try { await refreshMilestones(); } catch { /* ignore */ }
        setHidden((h) => { const n = new Set(h); n.delete(doc.id); return n; });
        explicit.current = { threshold: hit.threshold, mine: doc.id };
        setCer(null);
        return;
      }
    }
    setCer(null);
    if (doc.status === 'published') {
      setHidden((h) => { const n = new Set(h); n.delete(doc.id); return n; });
      const L = points.get(doc.id); if (L) setSelected(L);
      show({ kind: 'published', light: L || (doc as any) });
    } else show({ kind: 'pending', id: doc.id });
  };

  const meta = panel ? panelMeta(panel) : { wide: false, soft: false };
  const changeMode = (m: Mode) => { setMode(m); LS.set('ml_mode', m); };

  return (
    <AppCtx.Provider value={ctx}>
      <WorldMap
        ref={map} lights={lights} mode={resolveMode(mode)} selected={selected} sheetOpen={open}
        special={!!selected && !!milestoneFor(selected.id)}
        onTapLight={(id) => { const L = points.get(id); if (L) openLight(L); }}
        onTapGroup={(ids, n, ll, zoom) => { setSelected(null); show({ kind: 'group', ids, n }); map.current?.flyTo(ll[0], ll[1], zoom, true); }}
        onTapEmpty={() => { if (selected && open) close(); }}
        onNote={setNote}
        onMove={() => { /* lighting popover closes itself on outside pointer */ }}
      />

      <MilestoneWave run={wave} lights={lights} reduced={reducedMotion()}
        project={(lon, lat) => map.current?.project(lon, lat) || null} onDone={onWaveDone} />

      {/* Christmas Easter egg (Dec 1-25 only; settings and kill switch: SANTA in src/config.ts) */}
      <Santa mode={resolveMode(mode)} busy={!!wave} project={(lon, lat) => map.current?.project(lon, lat) || null}
        center={() => map.current?.center() || null} zoom={() => map.current?.zoom() || 0} />

      <main className="ui" id="main">
        <header className="top">
          <p className="eyebrow">BACKSTREET BOYS</p>
          <h1>Millennium Lights</h1>
        </header>
        <div className="mapbox" id="mapbox">
          {note ? <p className="mapnote">{note}</p> : null}
          <div className="zoom">
            <button aria-label="Go to your area" onClick={() => show({ kind: 'area' })}><LocateIcon /></button>
            <button aria-label="Zoom in" onClick={() => map.current?.zoomIn()}>+</button>
            <button aria-label="Zoom out" onClick={() => map.current?.zoomOut()}>−</button>
          </div>
        </div>
        <footer className="bottom">
          <p className="tag">Larger than life. Brighter together.</p>
          <button className="primary" id="bLight" onClick={() => show({ kind: 'form' })}>Light your lightstick</button>
          <div className="sec">
            <button className="ghost" onClick={() => show({ kind: 'explore' })}>Explore lights</button>
            <button className="ghost" onClick={() => show({ kind: 'find' })}>Find my lightstick</button>
          </div>
          <button className="stats" aria-label={`${lights.length} lightsticks lit, ${countries} countries represented. Show details.`} onClick={() => show({ kind: 'stats' })}>
            <b>{fmt(lights.length)}</b> lightsticks lit · <b>{fmt(countries)}</b> countries represented
          </button>
          <p className="foot">A worldwide fan celebration of the Backstreet Boys.</p>
          {CONFIG.MAP_PROVIDER === 'maplibre' ? (<>
            {/* Map credits (OpenStreetMap licence): full line in the corner on wide screens, behind an "i" button on smaller ones */}
            <p className="credits">Map <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> · Data <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a></p>
            <details className="credits-m">
              <summary aria-label="Map credits">i</summary>
              <p>Map <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> · Data <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a></p>
            </details>
          </>) : null}
        </footer>
      </main>

      <nav className="ltools" aria-label="Top countries">
        <button className="rankbtn" aria-label="Top countries: where the Millennium Lights shine brightest" onClick={() => show({ kind: 'countries' })}>
          <RankIcon /><span>Top countries</span>
        </button>
      </nav>
      <nav className="tools" aria-label="Site">
        <LightingMenu mode={mode} onChange={changeMode} />
        <a className="ib" href="/about" aria-label="About Millennium Lights"
          onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return; e.preventDefault(); show({ kind: 'about', push: true }); }}>
          <InfoIcon />
        </a>
        <button className="ib" aria-label="Share Millennium Lights" onClick={() => show({ kind: 'share', light: null })}><ShareIcon /></button>
      </nav>

      {/* The About text is part of the page HTML, so search engines read exactly what visitors see in the About panel. */}
      <section id="about" className="about-src" hidden aria-labelledby="aboutTitle">
        <h2 id="aboutTitle">One world. One fandom.</h2>
        <AboutContent />
      </section>

      <Sheet open={open} wide={meta.wide} soft={meta.soft} panelKey={String(panelKey)} onClose={close}>
        {panel ? <PanelView key={panelKey} panel={panel} /> : null}
      </Sheet>

      <Ceremony
        doc={cer?.doc || null} shake={!!cer?.shake}
        flyTo={(lon, lat) => map.current?.flyTo(lon, lat, 10, true)}
        target={() => map.current?.focusPoint(true) || [innerWidth / 2, innerHeight / 2]}
        onDone={onCeremonyDone}
      />
      <Toast />
    </AppCtx.Provider>
  );
}
