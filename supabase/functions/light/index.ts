// Millennium Lights — lighting a lightstick (Supabase Edge Function)
//
// The browser sends the lightstick here instead of writing to the database directly, so the
// "one lightstick per person" rules can't be skipped:
//   • optional Cloudflare Turnstile bot check (when TURNSTILE_SECRET is set)
//   • one lightstick per device (an anonymous random id the browser keeps)
//   • at most 3 a day per connection, and no duplicate or near-copy messages (checked in the database)
// IP addresses and device ids are only stored as salted hashes.
//
// Secrets (shared with the contact function — nothing new to add):
//   ALLOWED_ORIGINS   e.g. "https://bsbarmy.com,https://www.bsbarmy.com"
//   CONTACT_SALT      any long random text (or HASH_SALT, if you prefer a separate one)
//   TURNSTILE_SECRET  optional
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.

import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';
const ALLOWED = env('ALLOWED_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean);
const SALT = env('HASH_SALT') || env('CONTACT_SALT');

function corsHeaders(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin && ALLOWED.includes(origin) ? origin : (ALLOWED[0] ?? ''),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Vary': 'Origin',
  };
}
const reply = (body: unknown, status: number, h: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...h, 'Content-Type': 'application/json' } });
const str = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max);
async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  const h = corsHeaders(origin);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  if (req.method !== 'POST') return reply({ ok: false }, 405, h);
  if (!origin || !ALLOWED.includes(origin)) return reply({ ok: false, error: 'origin' }, 403, h);
  if (!SALT) { console.error('missing CONTACT_SALT / HASH_SALT'); return reply({ ok: false, error: 'config' }, 500, h); }

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply({ ok: false, error: 'invalid' }, 400, h); }

  // shape checks (the database checks every field again)
  const id = str(b.id, 16), device = str(b.device, 64), token = str(b.token, 64), country = str(b.country, 2);
  const color = b.color === 'white' ? 'white' : 'blue';
  const lon = Number(b.lon), lat = Number(b.lat), since = Number(b.since);
  if (!/^[a-z0-9]{6,16}$/.test(id) || !/^[a-z0-9]{16,64}$/.test(device) || token.length < 16 || !/^[A-Z]{2}$/.test(country)
      || !Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90 || !Number.isInteger(since)) {
    return reply({ ok: false, error: 'invalid' }, 400, h);
  }

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (env('TURNSTILE_SECRET')) {
    const form = new FormData();
    form.append('secret', env('TURNSTILE_SECRET'));
    form.append('response', str(b.turnstile, 2048));
    form.append('remoteip', ip);
    const v = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form })
      .then((r) => r.json()).catch(() => ({ success: false }));
    if (!v.success) return reply({ ok: false, error: 'bot_check' }, 400, h);
  }

  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const { data, error } = await db.rpc('light_stick', {
    p_id: id, p_color: color, p_name: str(b.name, 40), p_country: country, p_city: str(b.city, 60), p_since: since,
    p_msg: str(b.msg, 500), p_lon: lon, p_lat: lat, p_token: token,
    p_ip_hash: await sha256('ip:' + ip + SALT), p_device_hash: await sha256('device:' + device + SALT),
  });
  if (error) {
    console.error('light_stick failed', error);
    return reply({ ok: false, error: /required|invalid/.test(error.message || '') ? 'invalid' : 'server' }, /required|invalid/.test(error.message || '') ? 400 : 500, h);
  }
  return reply({ ok: true, status: data }, 200, h);
});
