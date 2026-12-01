// City search for the lighting form.
// Main source: Photon (komoot) over OpenStreetMap data. Backup when Photon is busy or down:
// Open-Meteo geocoding (GeoNames data). Only the city's approximate position is used — never the visitor's own location.
import { FEAT } from './world';

export type CityHit = { name: string; region: string; lon: number; lat: number; big?: boolean };
const PLACE_TYPES = new Set(['city', 'town', 'village', 'municipality', 'borough', 'suburb', 'hamlet', 'locality', 'quarter', 'neighbourhood']);
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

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
    out.push({ name: String(pr.name), region: String(pr.state || pr.county || ''), lon, lat, big: pr.osm_value === 'city' || pr.osm_value === 'town' });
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
    out.push({ name: String(g.name), region: String(g.admin1 || ''), lon: g.longitude, lat: g.latitude, big: (g.population || 0) >= 10000 || /^PPL(C|A)/.test(String(g.feature_code || '')) });
  }
  return out;
}

/** Suggestions for the city field. Falls back to the backup source if Photon fails. */
export async function searchCities(q: string, country: string, signal?: AbortSignal): Promise<CityHit[]> {
  const query = q.trim(); if (query.length < 2 || !country) return [];
  let out: CityHit[];
  try { out = await photon(query, country, signal); }
  catch (e) { if (signal?.aborted) throw e; out = await openMeteo(query, country, signal); }
  // Keep the source's own relevance order (it already favors well-known places), cities and towns first.
  // Sorting exact spellings first would put a hamlet called "Sevilla" above Seville, or "München" (a village) above Munich.
  return out.map((h, i) => [h, i] as const).sort((a, b) => (a[0].big ? 0 : 1) - (b[0].big ? 0 : 1) || a[1] - b[1]).map((x) => x[0]).slice(0, 6);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function withTimeout<T>(fn: (s: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { return await fn(ctl.signal); } finally { clearTimeout(t); }
}
/**
 * A city or town among the source's top results wins over a same-named hamlet
 * (Sevilla → Seville, not the hamlet in Huesca; München → Munich, not the village near Passau).
 * Otherwise the exact spelling, otherwise the first hit.
 */
const best = (city: string, hits: CityHit[]) =>
  hits.slice(0, 5).find((h) => h.big && norm(h.name) === norm(city))
  || hits.slice(0, 5).find((h) => h.big)
  || hits.find((h) => norm(h.name) === norm(city)) || hits[0];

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
