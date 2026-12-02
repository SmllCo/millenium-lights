// GET /api/points            → every published lightstick (for the map)
// GET /api/points?recent=1   → only the ones lit, approved or edited in the last 15 minutes
//
// A shared cache in front of Supabase. Vercel's CDN keeps each answer for everyone:
//   - the full list for 60 s (and serves the previous copy while refreshing, up to 5 min),
//   - the recent list for 20 s.
// So Supabase answers about once a minute per Vercel region, however many fans have the map open,
// instead of once per visitor every 90 seconds.
//
// Same format as the light_points() database function: [id, 'w'|'b', lon, lat, country, created_ms].
// Only public fields. Uses the public anon key, like the website itself.
//
// Environment variables (Vercel → Settings → Environment Variables):
//   SUPABASE_URL, SUPABASE_ANON_KEY   — already set for /light/<id> pages

const FULL = 'public, max-age=30, s-maxage=60, stale-while-revalidate=300';
const RECENT = 'public, max-age=10, s-maxage=20, stale-while-revalidate=60';

export default async function handler(req, res) {
  const recent = String((req.query && req.query.recent) || '') === '1';
  const base = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  if (!base || !key) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(500).json({ error: 'not_configured' });
  }
  try {
    const r = await fetch(`${base.replace(/\/$/, '')}/rest/v1/rpc/${recent ? 'light_points_recent' : 'light_points'}`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: recent ? '{"p_minutes":15}' : '{}',
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(`Supabase responded ${r.status}`);
    const body = await r.text();
    if (!body.startsWith('[')) throw new Error('Unexpected answer');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', recent ? RECENT : FULL);
    return res.status(200).send(body);
  } catch (e) {
    // Don't cache failures: the next visitor tries again (and the browser falls back to Supabase).
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'unavailable' });
  }
}
