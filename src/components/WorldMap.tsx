// The world: a 3D globe that flattens to street level, recolored in the Millennium palette.
// Two interchangeable engines (VITE_MAP_PROVIDER):
//   'mapbox'   — Mapbox GL JS + Mapbox dark style (billed per map load above 50,000/month)
//   'maplibre' — MapLibre GL JS (open source) + OpenFreeMap vector tiles (free, no key, no limits)
// Everything else — lights, clusters, colors, lighting modes, flying — is shared.
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { BLUE, CONFIG, WHITE } from '../config';
import { CENT, guessCountry } from '../lib/countries';
import { LightClusters, pickLevel } from '../lib/cluster';
import { MPAL, ModeName, Pal, hex, mixPal } from '../lib/palette';
import type { LightPoint } from '../lib/store';
import { isMobileWidth, reducedMotion, shownAt } from '../lib/util';

export type MapApi = {
  flyTo(lon: number, lat: number, zoom: number, sheet?: boolean, done?: () => void): void;
  reset(): void;
  zoomIn(): void;
  zoomOut(): void;
  zoom(): number;
  focusPoint(sheet: boolean): [number, number];
  ease(sheet: boolean): void;
  /** Screen position of a point, or null when it is off screen or on the far side of the globe. */
  project(lon: number, lat: number): [number, number] | null;
  isReady(): boolean;
  /** The map centre [lon, lat], or null before the map is ready. */
  center(): [number, number] | null;
  /** The map zoom at which this light is no longer inside a cluster. */
  soloZoom(L: { id: string; lon: number; lat: number }): number;
};
type Props = {
  lights: LightPoint[];
  mode: ModeName;
  selected: LightPoint | null;
  sheetOpen: boolean;
  special?: boolean;   // temporary blue-and-white milestone halo on the selected light
  onTapLight(id: string): void;
  onTapGroup(ids: string[], n: number, ll: [number, number], zoom: number): void;
  onTapEmpty(): void;
  onNote(text: string): void;
  onMove(): void;
};

const homeZoom = () => (isMobileWidth() ? .95 : 1.55);
function basePad() {
  const t = document.querySelector('.top')?.getBoundingClientRect(), b = document.querySelector('.bottom')?.getBoundingClientRect();
  return { top: Math.round((t?.bottom || 0) + 4), bottom: Math.round(innerHeight - (b?.top || innerHeight) + 4), left: 0, right: 0 };
}
function padFor(sheet: boolean) {
  const p = basePad();
  if (sheet) { if (isMobileWidth()) p.bottom = Math.round(innerHeight * .56); else p.right = 440; }
  return p;
}
const LIBRE = CONFIG.MAP_PROVIDER === 'maplibre';
/**
 * How the lights look. Tuned at ~6,000 lights (Dec 2026): smaller halos and a tighter cluster radius
 * show more separate lights in dense areas (Europe, Mexico) without the glows melting together.
 * Was: clusterRadius 26, halo 1, core 1, clusterMax 2.8, clusterGrowth .28.
 */
const LOOK = {
  clusterRadius: 22,   // px: lights closer than this on screen merge into one cluster
  halo: .8,            // outer glow and its dark shade: -20 %
  core: .88,           // bright centre and inner glow: -12 %
  clusterMax: 2.4,     // a big cluster is at most 2.4x the size of a single light (was 2.8x)
  clusterGrowth: .25,  // how fast clusters grow with their number of lights (log scale)
};
/** Clusters up to this level; above it every light is shown on its own. */
const CLUSTER_MAX = 10;
/**
 * The zoom used to pick the clustering level. On MapLibre's globe the map zoom changes when the centre moves
 * north or south (the globe keeps its size), which used to regroup every cluster during a simple drag.
 * Undoing that correction gives a number that only changes when the visitor really zooms. It's referred to
 * 35° (between Mexico, Europe and South America) so clusters keep roughly the size they had.
 * Mapbox's globe doesn't do this, so there the map zoom is used as is.
 */
const REF_LAT = 35;
const latFactor = (lat: number) => Math.log2(Math.cos((REF_LAT * Math.PI) / 180) / Math.max(.05, Math.cos((lat * Math.PI) / 180)));
const levelZoom = (zoom: number, lat: number) => (LIBRE ? zoom + latFactor(lat) : zoom);
const mapZoomFor = (lvlZoom: number, lat: number) => (LIBRE ? lvlZoom - latFactor(lat) : lvlZoom);
const rgba = (h: string, a: number) => { const [r, g, b] = hex(h); return `rgba(${r},${g},${b},${a})`; };

export const WorldMap = forwardRef<MapApi, Props>(function WorldMap(props, ref) {
  const box = useRef<HTMLDivElement>(null);
  const hl = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const marker = useRef<any>(null);
  const ready = useRef(false);
  const pendingFly = useRef<null | (() => void)>(null);
  const clusters = useRef(new LightClusters(LOOK.clusterRadius, CLUSTER_MAX));
  const loadClusters = (ls: LightPoint[]) => clusters.current.load(ls.map((L) => { const [lon, lat] = shownAt(L); return { id: L.id, lon, lat, color: L.color }; }));
  const level = useRef(-1);   // the clustering level on screen
  const api = useRef<MapApi | null>(null);
  const paint = useRef<[string, string, string][]>([]);
  const pal = useRef<Pal | null>(null);
  const cb = useRef(props); cb.current = props;


  function paintMap(P: Pal) {
    const m = map.current; if (!ready.current || !m) return;
    const boost = Math.min(1, Math.log10(cb.current.lights.length + 1) / 6);
    const val: Pal = { ...P, glowLine: rgba(P.glow, P.glowA * (1 + boost)), waterLabel: rgba(P.label, .7) };
    for (const [id, prop, key] of paint.current) { try { m.setPaintProperty(id, prop, val[key]); } catch { /* layer missing */ } }
    if (LIBRE) {
      // MapLibre: atmosphere around the globe + the space color behind it
      try { m.setSky({ 'sky-color': P.high, 'horizon-color': P.fog, 'fog-color': P.fog, 'sky-horizon-blend': .6, 'horizon-fog-blend': .6, 'fog-ground-blend': .7, 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, .8, 6, .6, 10, 0] }); } catch { /* ignore */ }
      if (box.current) box.current.style.background = P.space;
    } else {
      try { m.setFog({ range: [1, 9], color: P.fog, 'high-color': P.high, 'horizon-blend': .07 + boost * .03, 'space-color': P.space, 'star-intensity': 0 }); } catch { /* ignore */ }
    }
    try {
      m.setPaintProperty('ml-glow', 'circle-opacity', Math.min(1, .5 * P.gain * (1 + boost * .3)));
      m.setPaintProperty('ml-mid', 'circle-opacity', Math.min(1, .8 * P.gain));
      m.setPaintProperty('ml-shade', 'circle-opacity', P.ring);
    } catch { /* ignore */ }
  }

  function classifyStyle() {
    const m = map.current; paint.current = [];
    // Mapbox Streets and OpenMapTiles (OpenFreeMap) layer names are both recognized.
    const hide = /poi|transit|airport|aerodrome|ferry|aerialway|natural-point|road-exit|road-number-shield|road_shield|highway-shield|shield|oneway|golf|ski|path-pedestrian-label|building-number|block-number|housenumber|landuse-label|mountain_peak|railway|rail/;
    for (const l of m.getStyle().layers) {
      if (l.id.startsWith('ml-')) continue;
      const sl = l['source-layer'] || '', id = l.id;
      if (hide.test(id)) { m.setLayoutProperty(id, 'visibility', 'none'); continue; }
      // MapLibre/OpenFreeMap: a clean map like before — no roads, railways, airports or land-use patches
      if (LIBRE && (/^(transportation|transportation_name|aeroway|landuse|landcover|park)$/.test(sl) || /highway|road|bridge|tunnel|aeroway|landuse|landcover|park|wood|grass|ice|sand/.test(id))) {
        m.setLayoutProperty(id, 'visibility', 'none'); continue;
      }
      if (LIBRE && l.type === 'line' && (sl === 'boundary' || /boundary/.test(id))) dropMaritime(m, id);
      if (LIBRE && (sl === 'waterway' || /waterway|river/.test(id))) { try { m.setLayerZoomRange(id, Math.max(8, l.minzoom || 0), l.maxzoom ?? 24); } catch { /* ignore */ } }
      if (l.type === 'background') paint.current.push([id, 'background-color', 'land']);
      else if (l.type === 'fill') {
        if (sl === 'water' || /water/.test(id)) paint.current.push([id, 'fill-color', 'water']);
        else if (sl === 'building' || /building/.test(id)) paint.current.push([id, 'fill-color', 'building']);
        else if (/landuse|landcover|park|national/.test(sl + id)) paint.current.push([id, 'fill-color', 'park']);
        else paint.current.push([id, 'fill-color', 'land']);
        try { m.setPaintProperty(id, 'fill-outline-color', 'rgba(0,0,0,0)'); } catch { /* ignore */ }
      } else if (l.type === 'fill-extrusion') paint.current.push([id, 'fill-extrusion-color', 'building']);
      else if (l.type === 'line') {
        if (sl === 'admin' || sl === 'boundary' || /admin|boundary/.test(id)) paint.current.push([id, 'line-color', /-bg/.test(id) ? 'glowLine' : /admin-0|country|_2\b|level.?2|disputed/.test(id) ? 'admin0' : 'admin1']);
        else if (sl === 'waterway' || /waterway|water/.test(id)) paint.current.push([id, 'line-color', 'water']);
        else if (/motorway|trunk|primary|major/.test(id)) paint.current.push([id, 'line-color', 'roadMajor']);
        else paint.current.push([id, 'line-color', 'road']);
      } else if (l.type === 'symbol') {
        try { m.setPaintProperty(id, 'icon-opacity', 0); } catch { /* ignore */ }
        if (LIBRE) tameLabel(m, l, sl);
        const major = /country|continent|state|settlement-major|settlement-label|place-city|place_city|city/.test(id);
        paint.current.push([id, 'text-color', /water|marine/.test(id) ? 'waterLabel' : major ? 'labelMajor' : 'label']);
        paint.current.push([id, 'text-halo-color', 'halo']);
      } else if (l.type === 'hillshade') m.setLayoutProperty(id, 'visibility', 'none');
    }
  }

  /** OpenFreeMap: hide borders drawn at sea (territorial waters around coasts and islands) and keep
   *  state/province borders for when you zoom in; country borders on land stay as they are. */
  function dropMaritime(m: any, id: string) {
    const LEG = ['==', '!=', '<', '<=', '>', '>=', 'in', '!in'];
    // style filters come in two syntaxes (old "legacy" and newer expressions) that can't be mixed
    const legacy = (f: any): boolean => Array.isArray(f) && (
      ['all', 'any', 'none'].includes(f[0]) ? f.slice(1).some(legacy) : f[0] === '!has' || (LEG.includes(f[0]) && typeof f[1] === 'string'));
    try {
      const f = m.getFilter(id);
      const notSea = legacy(f) ? ['!=', 'maritime', 1] : ['!=', ['get', 'maritime'], 1];
      m.setFilter(id, f ? ['all', f, notSea] : notSea);
    } catch { /* keep the layer as it is */ }
    // state/province borders (admin level 3 and up) fade in only from zoom 5–6.5; country borders always show
    try {
      m.setPaintProperty(id, 'line-opacity', ['interpolate', ['linear'], ['zoom'],
        5, ['case', ['<=', ['to-number', ['get', 'admin_level'], 2], 2], 1, 0],
        6.5, 1]);
    } catch { /* ignore */ }
  }

  /**
   * OpenFreeMap labels: English names only, and fewer of them when zoomed out — like the Mapbox look:
   * continents on the globe, countries from zoom 3, cities from 4.5, states/provinces and small places only up close.
   */
  function tameLabel(m: any, l: any, sl: string) {
    const id = l.id;
    const raw = ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name:latin'], ['get', 'name']];
    // "Valladolid City" → "Valladolid", "Murcia City" → "Murcia"; names where "City" belongs stay whole
    const KEEP = ['Mexico City', 'Guatemala City', 'Panama City', 'Kuwait City', 'Vatican City', 'Ho Chi Minh City', 'Quezon City',
      'Salt Lake City', 'Oklahoma City', 'Kansas City', 'New York City', 'Atlantic City', 'Carson City', 'Jersey City', 'Quebec City', 'Cebu City', 'Davao City'];
    const len = ['length', ['to-string', raw]];
    const en = ['case',
      ['all', ['>', len, 5], ['==', ['slice', ['to-string', raw], ['-', len, 5]], ' City'], ['!', ['in', ['to-string', raw], ['literal', KEEP]]]],
      ['slice', ['to-string', raw], 0, ['-', len, 5]],
      raw];
    try { if (m.getLayoutProperty(id, 'text-field') !== undefined) m.setLayoutProperty(id, 'text-field', en); } catch { /* not a text layer */ }
    // only ever raise the zoom at which a label appears; keep the style's own upper limit
    const from = (z: number) => { try { m.setLayerZoomRange(id, Math.max(z, l.minzoom || 0), l.maxzoom ?? 24); } catch { /* ignore */ } };
    if (sl === 'place' || /place/.test(id)) {
      if (/continent/.test(id)) m.setLayoutProperty(id, 'visibility', 'none');          // drawn by us instead
      else if (/country/.test(id)) from(3);
      else if (/state|province/.test(id)) from(6);
      else if (/capital|city/.test(id)) from(4.5);
      else from(8);                                                                        // towns, villages, suburbs…
    } else if (sl === 'transportation_name' || /road|highway|street/.test(id)) from(11);
  }

  /** Continent names on the globe (OpenFreeMap has none at this zoom). Same spaced capitals as before. */
  function addContinentLabels() {
    const m = map.current;
    const C: [string, number, number][] = [['North America', -100, 46], ['South America', -60, -14], ['Europe', 16, 53], ['Africa', 19, 6], ['Asia', 92, 46], ['Oceania', 135, -24]];
    m.addSource('ml-continents', { type: 'geojson', data: { type: 'FeatureCollection', features: C.map(([n, x, y]) => ({ type: 'Feature', properties: { n }, geometry: { type: 'Point', coordinates: [x, y] } })) } });
    m.addLayer({
      id: 'ml-continent', type: 'symbol', source: 'ml-continents', maxzoom: 3,
      layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-transform': 'uppercase', 'text-letter-spacing': .12, 'text-max-width': 8 },
      paint: { 'text-color': '#D5E3F8', 'text-halo-color': '#0B0E1C', 'text-halo-width': 1.2, 'text-opacity': .85 },
    });
    paint.current.push(['ml-continent', 'text-color', 'labelMajor'], ['ml-continent', 'text-halo-color', 'halo']);
  }

  function addLightLayers() {
    const m = map.current;
    loadClusters(cb.current.lights);
    level.current = pickLevel(-1, levelZoom(m.getZoom(), m.getCenter().lat));
    m.addSource('ml-lights', { type: 'geojson', data: clusters.current.features(level.current) });
    m.on('move', () => showLevel());
    const F = ['case', ['has', 'point_count'], ['min', LOOK.clusterMax, ['+', 1, ['*', LOOK.clusterGrowth, ['ln', ['get', 'point_count']]]]], 1];
    const white = ['case', ['has', 'point_count'], ['>', ['*', 2, ['get', 'w']], ['get', 'point_count']], ['==', ['get', 'c'], 'w']];
    const colr = ['case', white, '#e9f3ff', BLUE];
    const size = (k: number, a: number, b: number, c: number, d: number) => ['interpolate', ['linear'], ['zoom'], 0, ['*', a * k, F], 5, ['*', b * k, F], 10, ['*', c * k, F], 16, ['*', d * k, F]];
    const base = { source: 'ml-lights', type: 'circle' };
    m.addLayer({ ...base, id: 'ml-shade', paint: { 'circle-radius': size(LOOK.halo, 7, 9, 12, 15), 'circle-color': '#08101f', 'circle-blur': 1, 'circle-opacity': 0 } });
    m.addLayer({ ...base, id: 'ml-glow', paint: { 'circle-radius': size(LOOK.halo, 13, 17, 24, 30), 'circle-color': colr, 'circle-blur': 1, 'circle-opacity': .5 } });
    m.addLayer({ ...base, id: 'ml-mid', paint: { 'circle-radius': size(LOOK.core, 4.2, 5.4, 7.5, 9.5), 'circle-color': colr, 'circle-blur': .7, 'circle-opacity': .8 } });
    m.addLayer({ ...base, id: 'ml-core', paint: { 'circle-radius': size(LOOK.core, 1.7, 2.1, 2.8, 3.4), 'circle-color': '#ffffff', 'circle-blur': .2 } });
    m.on('mouseenter', 'ml-glow', () => { m.getCanvas().style.cursor = 'pointer'; });
    m.on('mouseleave', 'ml-glow', () => { m.getCanvas().style.cursor = ''; });
  }

  /** Shows the clustering level that fits the current zoom; with force, re-sends it (lights changed). */
  function showLevel(force = false) {
    const m = map.current; if (!m) return;
    const L = pickLevel(level.current, levelZoom(m.getZoom(), m.getCenter().lat));
    if (L === level.current && !force) return;
    level.current = L;
    m.getSource('ml-lights')?.setData(clusters.current.features(L));
  }


  function tapAt(pt: { x: number; y: number }) {
    const m = map.current, r = isMobileWidth() ? 20 : 14;
    const fs = m.queryRenderedFeatures([[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]], { layers: ['ml-glow'] });
    if (!fs.length) return cb.current.onTapEmpty();
    const near = fs.map((f: any) => { const p = m.project(f.geometry.coordinates); return [Math.hypot(p.x - pt.x, p.y - pt.y), f] as [number, any]; }).sort((a: any, b: any) => a[0] - b[0]);
    const f = near[0][1];
    if (f.properties.cluster) {
      const cid = f.properties.cluster_id, n = f.properties.point_count, ll = f.geometry.coordinates;
      const ids = clusters.current.leaves(cid, 60);
      const z = mapZoomFor(clusters.current.expansionZoom(cid) + .5, ll[1]);   // a bit past the split, in map zoom
      cb.current.onTapGroup(ids, n, ll, Math.min(16, Math.max(z, m.getZoom() + .5)));
    } else {
      const close = near.filter((x: any) => !x[1].properties.cluster && x[0] < 8);
      if (close.length > 1) { const ids = near.filter((x: any) => !x[1].properties.cluster).map((x: any) => x[1].properties.id); cb.current.onTapGroup(ids, ids.length, f.geometry.coordinates, m.getZoom() + 1.5); }
      else cb.current.onTapLight(f.properties.id);
    }
  }

  // create the map once (the map engine is loaded on demand so the page text and buttons appear first)
  useEffect(() => {
    let cancelled = false;
    if (!LIBRE && !CONFIG.MAPBOX_TOKEN) { cb.current.onNote('Add your Mapbox access token (VITE_MAPBOX_TOKEN) to show the world map.'); return; }
    (async () => {
      let gl: any;
      try {
        if (LIBRE) { await import('maplibre-gl/dist/maplibre-gl.css'); gl = (await import('maplibre-gl')).default; }
        else { await import('mapbox-gl/dist/mapbox-gl.css'); gl = (await import('mapbox-gl')).default; }
      } catch { cb.current.onNote('The map could not load. Check your connection and refresh.'); return; }
      if (cancelled || !box.current) return;
      const g = guessCountry(), c = CENT[g] || [10, 25];
      const common = {
        container: box.current, center: [c[0], Math.max(-15, Math.min(35, c[1]))], zoom: homeZoom(), minZoom: .6, maxZoom: 18,
        attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, renderWorldCopies: false,
      };
      let m: any;
      if (LIBRE) {
        m = new gl.Map({ ...common, style: CONFIG.MAP_STYLE_URL });
      } else {
        gl.accessToken = CONFIG.MAPBOX_TOKEN;
        m = new gl.Map({ ...common, accessToken: CONFIG.MAPBOX_TOKEN, style: 'mapbox://styles/mapbox/dark-v11', projection: 'globe', logoPosition: 'bottom-left', padding: basePad() });
      }
      map.current = m;
      m.touchZoomRotate.disableRotation();
      // Map credits: MapLibre/OpenFreeMap shows "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" in full
      // on wider screens and as an (i) button on phones; Mapbox keeps its compact credit + logo.
      // MapLibre: the map credits are shown in the page footer (see App.tsx, .credits). Mapbox keeps its own control.
      if (!LIBRE) m.addControl(new gl.AttributionControl({ compact: true }), 'bottom-right');
      m.on('style.load', () => {
        if (LIBRE) { try { m.setProjection({ type: 'globe' }); } catch { /* older MapLibre: flat map */ } m.setPadding(basePad()); }
        classifyStyle(); if (LIBRE) addContinentLabels(); addLightLayers(); ready.current = true;
        pal.current = MPAL[cb.current.mode]; paintMap(pal.current);
        const fly = pendingFly.current; pendingFly.current = null; if (fly) requestAnimationFrame(() => fly());
        const L = cb.current.selected;   // a light opened before the map was ready gets its highlight now
        if (L && marker.current && hl.current) { hl.current.style.setProperty('--c', L.color === 'white' ? WHITE : BLUE); hl.current.style.display = 'block'; marker.current.setLngLat(shownAt(L)).addTo(m); }
      });
      m.on('click', (e: any) => tapAt(e.point));
      m.on('movestart', (e: any) => { if (e.originalEvent) cb.current.onMove(); });
      marker.current = new gl.Marker({ element: hl.current, anchor: 'center' });
    })();
    const onResize = () => { const m = map.current; if (m) { m.resize(); if (!cb.current.sheetOpen) m.setPadding(basePad()); } };
    addEventListener('resize', onResize);
    return () => { cancelled = true; removeEventListener('resize', onResize); map.current?.remove(); map.current = null; ready.current = false; };
  }, []);

  // lights changed
  useEffect(() => {
    const m = map.current; if (!ready.current || !m) return;
    loadClusters(props.lights); showLevel(true);
    if (pal.current) paintMap(pal.current);
  }, [props.lights]);

  // lighting mode changed: smooth transition within the palette
  useEffect(() => {
    const to = MPAL[props.mode], from = pal.current;
    if (!ready.current || !from || reducedMotion()) { if (ready.current) { pal.current = to; paintMap(to); } return; }
    let i = 0; const steps = 12;
    const t = setInterval(() => { i++; const x = i / steps, e = x * x * (3 - 2 * x); const p = mixPal(from, to, e); pal.current = p; paintMap(p); if (i >= steps) clearInterval(t); }, 60);
    return () => clearInterval(t);
  }, [props.mode]);

  // highlight of the selected light
  useEffect(() => {
    const mk = marker.current, L = props.selected;
    if (!mk || !map.current) return;
    if (L) { hl.current!.style.setProperty('--c', L.color === 'white' ? WHITE : BLUE); hl.current!.style.display = 'block'; mk.setLngLat(shownAt(L)).addTo(map.current); }
    else mk.remove();
  }, [props.selected]);

  useImperativeHandle(ref, () => (api.current = {
    flyTo(lon, lat, zoom, sheet = cb.current.sheetOpen, done) {
      const m = map.current;
      // A /light/<id> link can open before the map has finished starting (the lights arrive from the cache
      // first). Keep the flight and make it as soon as the map is ready, instead of losing it.
      if (!m || !ready.current) { pendingFly.current = () => api.current?.flyTo(lon, lat, zoom, sheet, done); return; }
      const z = Math.max(.6, Math.min(18, zoom));
      if (done) m.once('moveend', () => done());
      m.flyTo({ center: [lon, lat], zoom: z, padding: padFor(sheet), duration: reducedMotion() ? 0 : Math.min(2600, 1200 + Math.abs(m.getZoom() - z) * 120), curve: 1.5, essential: true });
    },
    reset() { const m = map.current; if (m) m.flyTo({ center: m.getCenter(), zoom: homeZoom(), padding: basePad(), duration: reducedMotion() ? 0 : 1400, essential: true }); },
    zoomIn() { map.current?.zoomIn({ duration: reducedMotion() ? 0 : 400 }); },
    zoomOut() { map.current?.zoomOut({ duration: reducedMotion() ? 0 : 400 }); },
    zoom() { return map.current ? map.current.getZoom() : 0; },
    soloZoom(L) { return mapZoomFor(clusters.current.soloLevel(L.id) + .3, shownAt(L)[1]); },
    focusPoint(sheet) { const p = padFor(sheet); return [p.left + (innerWidth - p.left - p.right) / 2, p.top + (innerHeight - p.top - p.bottom) / 2]; },
    ease(sheet) { map.current?.easeTo({ padding: padFor(sheet), duration: reducedMotion() ? 0 : 500 }); },
    isReady() { return !!map.current && ready.current && map.current.loaded(); },
    center() { const c = map.current?.getCenter(); return c && ready.current ? [c.lng, c.lat] : null; },
    project(lon, lat) {
      const m = map.current; if (!m || !ready.current) return null;
      if (m.getZoom() < 6) {   // globe: skip the far side
        const c = m.getCenter(), r = Math.PI / 180;
        const cosd = Math.sin(c.lat * r) * Math.sin(lat * r) + Math.cos(c.lat * r) * Math.cos(lat * r) * Math.cos((lon - c.lng) * r);
        if (cosd < .12) return null;
      }
      const p = m.project([lon, lat]);
      if (p.x < -40 || p.y < -40 || p.x > innerWidth + 40 || p.y > innerHeight + 40) return null;
      return [p.x, p.y];
    },
  } as MapApi), []);

  return (
    <>
      <div id="map" ref={box} role="region" aria-label="Interactive world map of Backstreet Boys fan lightsticks" aria-describedby="mapDesc" />
      <p id="mapDesc" className="sr">Each glowing point on the map is a lightstick lit by a Backstreet Boys fan. Use Explore lights for a list of lightsticks, or Find my lightstick to locate your own.</p>
      <div className={'hl' + (props.special ? ' special' : '')} ref={hl} aria-hidden="true"><i /><i /><b /></div>
    </>
  );
});
