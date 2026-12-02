// Country outlines (loaded once from a CDN, only when needed) — used only to place each light at an
// approximate point inside its country, never shown on screen.
import { geoArea, geoBounds, geoCentroid, geoContains, geoDistance } from 'd3-geo';
import { CENT, COUNTRIES } from './countries';
import { hash, loadScript, rng } from './util';

type Feat = { geo: any; bounds: [[number, number], [number, number]]; area: number; r: number };
export const FEAT = new Map<string, Feat>();

function decodeEc(json: any) {
  if (!json || !json.UTF8Encoding) return json;
  const sc = json.UTF8Scale || 1024;
  const dec = (s: string, off: number[]) => { const r: number[][] = []; let px = off[0], py = off[1]; for (let i = 0; i < s.length; i += 2) { let x = s.charCodeAt(i) - 64, y = s.charCodeAt(i + 1) - 64; x = (x >> 1) ^ (-(x & 1)); y = (y >> 1) ^ (-(y & 1)); x += px; y += py; px = x; py = y; r.push([x / sc, y / sc]); } return r; };
  for (const f of json.features) {
    const g = f.geometry, c = g.coordinates, eo = g.encodeOffsets;
    for (let i = 0; i < c.length; i++) { if (g.type === 'Polygon') c[i] = dec(c[i], eo[i]); else for (let j = 0; j < c[i].length; j++) c[i][j] = dec(c[i][j], eo[i][j]); }
  }
  json.UTF8Encoding = false; return json;
}
function rewind(geo: any) {
  const fix = (rings: any) => (geoArea({ type: 'Polygon', coordinates: rings } as any) > 2 * Math.PI ? rings.map((r: any) => r.slice().reverse()) : rings);
  if (geo.type === 'Polygon') return { type: 'Polygon', coordinates: fix(geo.coordinates) };
  if (geo.type === 'MultiPolygon') return { type: 'MultiPolygon', coordinates: geo.coordinates.map(fix) };
  return geo;
}
const NAME2ISO: Record<string, string> = {};
COUNTRIES.forEach((o) => { NAME2ISO[o.n.toLowerCase().replace(/’/g, "'")] = o.c; });
Object.assign(NAME2ISO, { 'united states': 'US', 'united states of america': 'US', 'russia': 'RU', 'south korea': 'KR', 'korea': 'KR', 'dem. rep. korea': 'KP', 'czech rep.': 'CZ', 'czechia': 'CZ', 'dem. rep. congo': 'CD', 'congo': 'CG', 'bosnia and herz.': 'BA', "côte d'ivoire": 'CI', 'central african rep.': 'CF', 'dominican rep.': 'DO', 's. sudan': 'SS', 'eq. guinea': 'GQ', 'lao pdr': 'LA', 'macedonia': 'MK', 'w. sahara': 'EH', 'solomon is.': 'SB', 'falkland is.': 'FK', 'fr. s. antarctic lands': 'TF', 'n. cyprus': 'CY', 'myanmar': 'MM', 'vietnam': 'VN', 'united kingdom': 'GB' });

// Natural Earth country shapes (world-atlas, ~100 KB TopoJSON). Decoded here so no extra library is needed.
function topoFeatures(topo: any, name: string) {
  const tf = topo.transform;
  const arcs: number[][][] = topo.arcs.map((arc: number[][]) => {
    let x = 0, y = 0;
    return arc.map(([a, b]) => (tf ? (x += a, y += b, [x * tf.scale[0] + tf.translate[0], y * tf.scale[1] + tf.translate[1]]) : [a, b]));
  });
  const ring = (idx: number[]) => { const pts: number[][] = []; idx.forEach((i, k) => { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; pts.push(...(k ? a.slice(1) : a)); }); return pts; };
  return topo.objects[name].geometries.map((g: any) => ({
    type: 'Feature', id: g.id, properties: g.properties || {},
    geometry: g.type === 'Polygon' ? { type: 'Polygon', coordinates: g.arcs.map(ring) }
      : g.type === 'MultiPolygon' ? { type: 'MultiPolygon', coordinates: g.arcs.map((p: number[][]) => p.map(ring)) } : null,
  })).filter((f: any) => f.geometry);
}
Object.assign(NAME2ISO, { "côte d'ivoire": 'CI', 'eswatini': 'SZ', 'north korea': 'KP', 'laos': 'LA', 'kosovo': 'XK', 'palestine': 'PS', 'somaliland': 'SO', 'taiwan': 'TW', 'north macedonia': 'MK', 'turkey': 'TR', 'brunei': 'BN', 'timor-leste': 'TL', 'bahamas': 'BS', 'the bahamas': 'BS', 'syria': 'SY', 'iran': 'IR', 'bolivia': 'BO', 'venezuela': 'VE', 'tanzania': 'TZ', 'moldova': 'MD', 'greenland': 'GL', 'puerto rico': 'PR', 'new caledonia': 'NC' });

let loading: Promise<void> | null = null;
/** Loads country shapes once (only when a panel needs them). */
export function loadWorld() {
  if (loading) return loading;
  const w = window as any;
  const tries = [
    async () => { const r = await fetch('https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json'); if (!r.ok) throw 0; return { features: topoFeatures(await r.json(), 'countries') }; },
    async () => { const r = await fetch('https://unpkg.com/world-atlas@2.0.2/countries-110m.json'); if (!r.ok) throw 0; return { features: topoFeatures(await r.json(), 'countries') }; },
    async () => { w.echarts = { registerMap: (_n: string, g: any) => { w.__ecw = g; } }; await loadScript('https://cdn.jsdelivr.net/npm/echarts@4.9.0/map/js/world.js'); return decodeEc(w.__ecw); },
  ];
  loading = (async () => {
    for (const t of tries) {
      try {
        const fc = await t();
        const feats = (fc?.features || []).filter((f: any) => f.geometry);
        if (feats.length < 100) continue;
        for (const f of feats) {
          let id = String(f.properties?.iso_a2 || (typeof f.id === 'string' && /^[A-Z]{2}$/.test(f.id) ? f.id : ''));
          if (!/^[A-Z]{2}$/.test(id)) id = NAME2ISO[String(f.properties?.name || '').toLowerCase().replace(/’/g, "'")] || '';
          if (!id || FEAT.has(id)) continue;
          try {
            const geo = rewind(f.geometry), c = geoCentroid(geo), b = geoBounds(geo) as any;
            const [[a, bb], [cc, d]] = b;
            const r = cc < a || cc - a > 300 ? Math.PI : Math.max(...[[a, bb], [cc, bb], [a, d], [cc, d]].map((p) => geoDistance(p as any, c))) + .02;
            FEAT.set(id, { geo, bounds: b, area: geoArea(geo), r });
          } catch { /* skip broken shape */ }
        }
        return;
      } catch { /* try the next source */ }
    }
  })();
  return loading;
}

// A point in the visitor's city: spread up to ~2 km around the city center so lights don't stack
// exactly on top of each other, and never more precise than the city itself.
// A light sits close to its city's center (the city comes from the search, never the visitor's location),
// spread a little so lights in the same city don't sit exactly on top of each other: within ~600 m,
// more of them near the center. (Was ±2 km, which put some lights of small coastal towns in the sea.)
export function placeInCity(lon: number, lat: number, id: string): [number, number] {
  const r = rng(hash(id + 'c'));
  const k = Math.cos((lat * Math.PI) / 180) || 1;
  const d = .0055 * Math.sqrt(r()), a = 2 * Math.PI * r();     // .0055° ≈ 600 m
  return [lon + (d * Math.cos(a)) / k, lat + d * Math.sin(a)];
}

// When no city is given (or it can't be found): an approximate point inside the chosen country.
export function placeFor(country: string, city: string, id: string): [number, number] {
  const r = city ? rng(hash(country + '|' + city.toLowerCase().trim())) : rng(hash(id));
  let base: [number, number] = CENT[country] || [0, 0];
  const f = FEAT.get(country);
  if (f) {
    const [[x0, y0], [x1, y1]] = f.bounds, span = x0 <= x1 ? x1 - x0 : x1 + 360 - x0;
    if (span < 60) {
      for (let i = 0; i < 50; i++) { let lon = x0 + span * r(); if (lon > 180) lon -= 360; const lat = y0 + (y1 - y0) * r(); if (geoContains(f.geo, [lon, lat])) { base = [lon, lat]; break; } }
    } else {
      for (let i = 0; i < 50; i++) { const lon = base[0] + (r() - .5) * 26, lat = base[1] + (r() - .5) * 12; if (geoContains(f.geo, [lon, lat])) { base = [lon, lat]; break; } }
    }
  }
  const r2 = rng(hash(id + 'j'));
  return [base[0] + (r2() - .5) * .08, base[1] + (r2() - .5) * .08];
}
