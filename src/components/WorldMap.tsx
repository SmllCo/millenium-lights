// The world: Mapbox GL JS globe that flattens to street level, recolored in the Millennium palette.
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { BLUE, CONFIG, WHITE } from '../config';
import { CENT, guessCountry } from '../lib/countries';
import { MPAL, ModeName, Pal, hex, mixPal } from '../lib/palette';
import type { LightPoint } from '../lib/store';
import { isMobileWidth, reducedMotion } from '../lib/util';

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
const rgba = (h: string, a: number) => { const [r, g, b] = hex(h); return `rgba(${r},${g},${b},${a})`; };

export const WorldMap = forwardRef<MapApi, Props>(function WorldMap(props, ref) {
  const box = useRef<HTMLDivElement>(null);
  const hl = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const marker = useRef<any>(null);
  const ready = useRef(false);
  const paint = useRef<[string, string, string][]>([]);
  const pal = useRef<Pal | null>(null);
  const cb = useRef(props); cb.current = props;

  const fc = (ls: LightPoint[]) => ({ type: 'FeatureCollection', features: ls.map((L) => ({ type: 'Feature', properties: { id: L.id, c: L.color === 'white' ? 'w' : 'b' }, geometry: { type: 'Point', coordinates: [L.lon, L.lat] } })) });

  function paintMap(P: Pal) {
    const m = map.current; if (!ready.current || !m) return;
    const boost = Math.min(1, Math.log10(cb.current.lights.length + 1) / 6);
    const val: Pal = { ...P, glowLine: rgba(P.glow, P.glowA * (1 + boost)), waterLabel: rgba(P.label, .7) };
    for (const [id, prop, key] of paint.current) { try { m.setPaintProperty(id, prop, val[key]); } catch { /* layer missing */ } }
    try { m.setFog({ range: [1, 9], color: P.fog, 'high-color': P.high, 'horizon-blend': .07 + boost * .03, 'space-color': P.space, 'star-intensity': 0 }); } catch { /* ignore */ }
    try {
      m.setPaintProperty('ml-glow', 'circle-opacity', Math.min(1, .5 * P.gain * (1 + boost * .3)));
      m.setPaintProperty('ml-mid', 'circle-opacity', Math.min(1, .8 * P.gain));
      m.setPaintProperty('ml-shade', 'circle-opacity', P.ring);
    } catch { /* ignore */ }
  }

  function classifyStyle() {
    const m = map.current; paint.current = [];
    const hide = /poi|transit|airport|ferry|aerialway|natural-point|road-exit|road-number-shield|golf|ski|path-pedestrian-label|building-number|block-number|landuse-label/;
    for (const l of m.getStyle().layers) {
      if (l.id.startsWith('ml-')) continue;
      const sl = l['source-layer'] || '', id = l.id;
      if (hide.test(id)) { m.setLayoutProperty(id, 'visibility', 'none'); continue; }
      if (l.type === 'background') paint.current.push([id, 'background-color', 'land']);
      else if (l.type === 'fill') {
        if (sl === 'water' || /water/.test(id)) paint.current.push([id, 'fill-color', 'water']);
        else if (sl === 'building' || /building/.test(id)) paint.current.push([id, 'fill-color', 'building']);
        else if (/landuse|landcover|park|national/.test(sl + id)) paint.current.push([id, 'fill-color', 'park']);
        else paint.current.push([id, 'fill-color', 'land']);
        try { m.setPaintProperty(id, 'fill-outline-color', 'rgba(0,0,0,0)'); } catch { /* ignore */ }
      } else if (l.type === 'fill-extrusion') paint.current.push([id, 'fill-extrusion-color', 'building']);
      else if (l.type === 'line') {
        if (sl === 'admin' || /admin/.test(id)) paint.current.push([id, 'line-color', /-bg/.test(id) ? 'glowLine' : /admin-0|country/.test(id) ? 'admin0' : 'admin1']);
        else if (sl === 'waterway' || /waterway|water/.test(id)) paint.current.push([id, 'line-color', 'water']);
        else if (/motorway|trunk|primary/.test(id)) paint.current.push([id, 'line-color', 'roadMajor']);
        else paint.current.push([id, 'line-color', 'road']);
      } else if (l.type === 'symbol') {
        try { m.setPaintProperty(id, 'icon-opacity', 0); } catch { /* ignore */ }
        const major = /country|continent|state|settlement-major|settlement-label|place-city/.test(id);
        paint.current.push([id, 'text-color', /water|marine/.test(id) ? 'waterLabel' : major ? 'labelMajor' : 'label']);
        paint.current.push([id, 'text-halo-color', 'halo']);
      } else if (l.type === 'hillshade') m.setLayoutProperty(id, 'visibility', 'none');
    }
  }

  function addLightLayers() {
    const m = map.current;
    m.addSource('ml-lights', { type: 'geojson', data: fc(cb.current.lights), cluster: true, clusterRadius: 26, clusterMaxZoom: 10, clusterProperties: { w: ['+', ['case', ['==', ['get', 'c'], 'w'], 1, 0]] } });
    const F = ['case', ['has', 'point_count'], ['min', 2.8, ['+', 1, ['*', .28, ['ln', ['get', 'point_count']]]]], 1];
    const white = ['case', ['has', 'point_count'], ['>', ['*', 2, ['get', 'w']], ['get', 'point_count']], ['==', ['get', 'c'], 'w']];
    const colr = ['case', white, '#e9f3ff', BLUE];
    const size = (a: number, b: number, c: number, d: number) => ['interpolate', ['linear'], ['zoom'], 0, ['*', a, F], 5, ['*', b, F], 10, ['*', c, F], 16, ['*', d, F]];
    const base = { source: 'ml-lights', type: 'circle' };
    m.addLayer({ ...base, id: 'ml-shade', paint: { 'circle-radius': size(7, 9, 12, 15), 'circle-color': '#08101f', 'circle-blur': 1, 'circle-opacity': 0 } });
    m.addLayer({ ...base, id: 'ml-glow', paint: { 'circle-radius': size(13, 17, 24, 30), 'circle-color': colr, 'circle-blur': 1, 'circle-opacity': .5 } });
    m.addLayer({ ...base, id: 'ml-mid', paint: { 'circle-radius': size(4.2, 5.4, 7.5, 9.5), 'circle-color': colr, 'circle-blur': .7, 'circle-opacity': .8 } });
    m.addLayer({ ...base, id: 'ml-core', paint: { 'circle-radius': size(1.7, 2.1, 2.8, 3.4), 'circle-color': '#ffffff', 'circle-blur': .2 } });
    m.on('mouseenter', 'ml-glow', () => { m.getCanvas().style.cursor = 'pointer'; });
    m.on('mouseleave', 'ml-glow', () => { m.getCanvas().style.cursor = ''; });
  }

  function tapAt(pt: { x: number; y: number }) {
    const m = map.current, r = isMobileWidth() ? 20 : 14;
    const fs = m.queryRenderedFeatures([[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]], { layers: ['ml-glow'] });
    if (!fs.length) return cb.current.onTapEmpty();
    const near = fs.map((f: any) => { const p = m.project(f.geometry.coordinates); return [Math.hypot(p.x - pt.x, p.y - pt.y), f] as [number, any]; }).sort((a: any, b: any) => a[0] - b[0]);
    const f = near[0][1], src = m.getSource('ml-lights');
    if (f.properties.cluster) {
      const cid = f.properties.cluster_id, n = f.properties.point_count, ll = f.geometry.coordinates;
      src.getClusterLeaves(cid, 60, 0, (err: any, leaves: any[]) => {
        if (err || !leaves) return;
        const ids = leaves.map((x) => x.properties.id);
        src.getClusterExpansionZoom(cid, (e2: any, z: number) => cb.current.onTapGroup(ids, n, ll, e2 ? m.getZoom() + 2 : Math.min(16, z + .5)));
      });
    } else {
      const close = near.filter((x: any) => !x[1].properties.cluster && x[0] < 8);
      if (close.length > 1) { const ids = near.filter((x: any) => !x[1].properties.cluster).map((x: any) => x[1].properties.id); cb.current.onTapGroup(ids, ids.length, f.geometry.coordinates, m.getZoom() + 1.5); }
      else cb.current.onTapLight(f.properties.id);
    }
  }

  // create the map once (Mapbox is loaded on demand so the page text and buttons appear first)
  useEffect(() => {
    let cancelled = false;
    if (!CONFIG.MAPBOX_TOKEN) { cb.current.onNote('Add your Mapbox access token (VITE_MAPBOX_TOKEN) to show the world map.'); return; }
    (async () => {
      let mapboxgl: any;
      try {
        await import('mapbox-gl/dist/mapbox-gl.css');
        mapboxgl = (await import('mapbox-gl')).default;
      } catch { cb.current.onNote('The map could not load. Check your connection and refresh.'); return; }
      if (cancelled || !box.current) return;
      const g = guessCountry(), c = CENT[g] || [10, 25];
      mapboxgl.accessToken = CONFIG.MAPBOX_TOKEN;
      const m = new mapboxgl.Map({
        container: box.current, accessToken: CONFIG.MAPBOX_TOKEN, style: 'mapbox://styles/mapbox/dark-v11', projection: 'globe',
        center: [c[0], Math.max(-15, Math.min(35, c[1]))], zoom: homeZoom(), minZoom: .6, maxZoom: 18,
        attributionControl: false, logoPosition: 'bottom-left', dragRotate: false, pitchWithRotate: false, touchPitch: false, renderWorldCopies: false, padding: basePad(),
      });
      map.current = m;
      m.touchZoomRotate.disableRotation();
      m.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-right');
      m.on('style.load', () => {
        classifyStyle(); addLightLayers(); ready.current = true;
        pal.current = MPAL[cb.current.mode]; paintMap(pal.current);
      });
      m.on('click', (e: any) => tapAt(e.point));
      m.on('movestart', (e: any) => { if (e.originalEvent) cb.current.onMove(); });
      marker.current = new mapboxgl.Marker({ element: hl.current, anchor: 'center' });
    })();
    const onResize = () => { const m = map.current; if (m) { m.resize(); if (!cb.current.sheetOpen) m.setPadding(basePad()); } };
    addEventListener('resize', onResize);
    return () => { cancelled = true; removeEventListener('resize', onResize); map.current?.remove(); map.current = null; ready.current = false; };
  }, []);

  // lights changed
  useEffect(() => {
    const m = map.current; if (!ready.current || !m) return;
    m.getSource('ml-lights')?.setData(fc(props.lights));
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
    if (L) { hl.current!.style.setProperty('--c', L.color === 'white' ? WHITE : BLUE); hl.current!.style.display = 'block'; mk.setLngLat([L.lon, L.lat]).addTo(map.current); }
    else mk.remove();
  }, [props.selected]);

  useImperativeHandle(ref, () => ({
    flyTo(lon, lat, zoom, sheet = cb.current.sheetOpen, done) {
      const m = map.current; if (!m) { done?.(); return; }
      const z = Math.max(.6, Math.min(18, zoom));
      if (done) m.once('moveend', () => done());
      m.flyTo({ center: [lon, lat], zoom: z, padding: padFor(sheet), duration: reducedMotion() ? 0 : Math.min(2600, 1200 + Math.abs(m.getZoom() - z) * 120), curve: 1.5, essential: true });
    },
    reset() { const m = map.current; if (m) m.flyTo({ center: m.getCenter(), zoom: homeZoom(), padding: basePad(), duration: reducedMotion() ? 0 : 1400, essential: true }); },
    zoomIn() { map.current?.zoomIn({ duration: reducedMotion() ? 0 : 400 }); },
    zoomOut() { map.current?.zoomOut({ duration: reducedMotion() ? 0 : 400 }); },
    zoom() { return map.current ? map.current.getZoom() : 0; },
    focusPoint(sheet) { const p = padFor(sheet); return [p.left + (innerWidth - p.left - p.right) / 2, p.top + (innerHeight - p.top - p.bottom) / 2]; },
    ease(sheet) { map.current?.easeTo({ padding: padFor(sheet), duration: reducedMotion() ? 0 : 500 }); },
    isReady() { return !!map.current && ready.current && map.current.loaded(); },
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
  }), []);

  return (
    <>
      <div id="map" ref={box} role="region" aria-label="Interactive world map of Backstreet Boys fan lightsticks" aria-describedby="mapDesc" />
      <p id="mapDesc" className="sr">Each glowing point on the map is a lightstick lit by a Backstreet Boys fan. Use Explore lights for a list of lightsticks, or Find my lightstick to locate your own.</p>
      <div className={'hl' + (props.special ? ' special' : '')} ref={hl} aria-hidden="true"><i /><i /><b /></div>
    </>
  );
});
