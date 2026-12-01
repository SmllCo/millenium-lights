// City search for the lighting form, using Photon (komoot) over OpenStreetMap data.
// Only the city's approximate position is used — never the visitor's own location.
import { FEAT } from './world';

export type CityHit = { name: string; region: string; lon: number; lat: number };
const PLACE_TYPES = new Set(['city', 'town', 'village', 'municipality', 'borough', 'suburb', 'hamlet', 'locality', 'quarter', 'neighbourhood']);
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export async function searchCities(q: string, country: string, signal?: AbortSignal): Promise<CityHit[]> {
  const query = q.trim(); if (query.length < 2 || !country) return [];
  const p = new URLSearchParams({ q: query, limit: '10', lang: 'en', osm_tag: 'place' });
  const f = FEAT.get(country);
  if (f) {
    const [[x0, y0], [x1, y1]] = f.bounds;
    if (x0 <= x1) p.set('bbox', [x0, y0, x1, y1].map((v) => v.toFixed(3)).join(','));
  }
  const r = await fetch('https://photon.komoot.io/api/?' + p.toString(), { signal });
  if (!r.ok) throw new Error('city search ' + r.status);
  const data = await r.json();
  const seen = new Set<string>(), out: CityHit[] = [];
  for (const ft of data.features || []) {
    const pr = ft.properties || {};
    if (String(pr.countrycode || '').toUpperCase() !== country) continue;
    if (pr.osm_key !== 'place' || !PLACE_TYPES.has(pr.osm_value)) continue;
    const [lon, lat] = ft.geometry?.coordinates || [];
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || !pr.name) continue;
    const key = norm(pr.name) + '|' + (pr.state || '');
    if (seen.has(key)) continue; seen.add(key);
    out.push({ name: String(pr.name), region: String(pr.state || pr.county || ''), lon, lat });
  }
  // exact name matches first, then larger places
  const rank = (h: CityHit) => (norm(h.name) === norm(query) ? 0 : norm(h.name).startsWith(norm(query)) ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b)).slice(0, 6);
}

/** Best match for a typed city, used when the visitor didn't pick a suggestion. */
export async function findCity(city: string, country: string): Promise<CityHit | null> {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 3500);
  try {
    const hits = await searchCities(city, country, ctl.signal);
    return hits.find((h) => norm(h.name) === norm(city)) || hits[0] || null;
  } catch { return null; } finally { clearTimeout(t); }
}

/** Like findCity, but says whether the city truly wasn't found ('none') or the search was unavailable ('error'). */
export async function lookupCity(city: string, country: string): Promise<CityHit | 'none' | 'error'> {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 3500);
  try {
    const hits = await searchCities(city, country, ctl.signal);
    return hits.find((h) => norm(h.name) === norm(city)) || hits[0] || 'none';
  } catch { return 'error'; } finally { clearTimeout(t); }
}
