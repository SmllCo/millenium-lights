// City search for the lighting form.
// Main source: Photon (komoot) over OpenStreetMap data. Backup when Photon is busy or down:
// Open-Meteo geocoding (GeoNames data). Only the city's approximate position is used — never the visitor's own location.
import { FEAT } from './world';

export type CityHit = { name: string; region: string; lon: number; lat: number };
const PLACE_TYPES = new Set(['city', 'town', 'village', 'municipality', 'borough', 'suburb', 'hamlet', 'locality', 'quarter', 'neighbourhood']);
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const rank = (q: string) => (h: CityHit) => (norm(h.name) === norm(q) ? 0 : norm(h.name).startsWith(norm(q)) ? 1 : 2);

async function photon(query: string, country: string, signal?: AbortSignal): Promise<CityHit[]> {
  const p = new URLSearchParams({ q: query, limit: '10', lang: 'en', osm_tag: 'place' });
  const f = FEAT.get(country);
  if (f) {
    const [[x0, y0], [x1, y1]] = f.bounds;
    if (x0 <= x1) p.set('bbox', [x0, y0, x1, y1].map((v) => v.toFixed(3)).join(','));
  }
  const r = await fetch('https://photon.komoot.io/api/?' + p.toString(), { signal });
  if (!r.ok) throw new Error('photon ' + r.status);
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
  return out;
}

async function openMeteo(query: string, country: string, signal?: AbortSignal): Promise<CityHit[]> {
  const p = new URLSearchParams({ name: query, count: '10', language: 'en', format: 'json', countryCode: country });
  const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + p.toString(), { signal });
  if (!r.ok) throw new Error('open-meteo ' + r.status);
  const data = await r.json();
  const seen = new Set<string>(), out: CityHit[] = [];
  for (const g of data.results || []) {
    if (String(g.country_code || '').toUpperCase() !== country) continue;
    if (g.feature_code && !String(g.feature_code).startsWith('PPL')) continue;   // populated places only
    if (!Number.isFinite(g.longitude) || !Number.isFinite(g.latitude) || !g.name) continue;
    const key = norm(g.name) + '|' + (g.admin1 || '');
    if (seen.has(key)) continue; seen.add(key);
    out.push({ name: String(g.name), region: String(g.admin1 || ''), lon: g.longitude, lat: g.latitude });
  }
  return out;
}

/** Suggestions for the city field. Falls back to the backup source if Photon fails. */
export async function searchCities(q: string, country: string, signal?: AbortSignal): Promise<CityHit[]> {
  const query = q.trim(); if (query.length < 2 || !country) return [];
  let out: CityHit[];
  try { out = await photon(query, country, signal); }
  catch (e) { if (signal?.aborted) throw e; out = await openMeteo(query, country, signal); }
  return out.sort((a, b) => rank(query)(a) - rank(query)(b)).slice(0, 6);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function withTimeout<T>(fn: (s: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { return await fn(ctl.signal); } finally { clearTimeout(t); }
}
const best = (city: string, hits: CityHit[]) => hits.find((h) => norm(h.name) === norm(city)) || hits.sort((a, b) => rank(city)(a) - rank(city)(b))[0];

/**
 * Finds the typed city when the visitor didn't pick a suggestion.
 * Tries Photon, then the backup, twice each with a pause. 'none' = truly not found in that country;
 * 'error' = every source was unreachable (the form then asks the visitor to try again — it never guesses a spot).
 */
export async function lookupCity(city: string, country: string): Promise<CityHit | 'none' | 'error'> {
  const sources = [photon, openMeteo];
  let answered = false;
  for (let round = 0; round < 2; round++) {
    for (const src of sources) {
      try {
        const hits = await withTimeout((s) => src(city.trim(), country, s), 6000);
        answered = true;
        if (hits.length) return best(city, hits);
      } catch { /* try the next source */ }
    }
    if (answered) return 'none';
    await wait(1200);
  }
  return 'error';
}

/** Kept for older callers: best match or null. */
export async function findCity(city: string, country: string): Promise<CityHit | null> {
  const r = await lookupCity(city, country);
  return typeof r === 'object' ? r : null;
}
