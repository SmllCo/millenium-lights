// Millennium Lights — contact form (Supabase Edge Function)
//
// Receives the contact form and forwards it by e-mail through Resend.
// The recipient address and all credentials live only in server-side secrets:
//   CONTACT_TO          where messages are delivered (never sent to the browser)
//   CONTACT_FROM        verified sender, e.g. "Millennium Lights <contact@bsbarmy.com>"
//   RESEND_API_KEY      Resend API key
//   ALLOWED_ORIGINS     comma-separated, e.g. "https://bsbarmy.com,https://www.bsbarmy.com"
//   CONTACT_SALT        any long random text (used to hash IPs for rate limiting)
//   TURNSTILE_SECRET    optional — Cloudflare Turnstile secret key
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.

import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';
const ALLOWED = env('ALLOWED_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean);
const PER_IP_PER_HOUR = 3;
const PER_IP_PER_DAY = 8;
const GLOBAL_PER_HOUR = 60;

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

const EMAIL_RE = /^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\]{2,}$/;
const clean = (v: unknown, max: number) =>
  String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();   // blocks header injection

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

  for (const k of ['CONTACT_TO', 'CONTACT_FROM', 'RESEND_API_KEY']) {
    if (!env(k)) { console.error(`missing secret ${k}`); return reply({ ok: false, error: 'config' }, 500, h); }
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ ok: false, error: 'invalid' }, 400, h); }

  // ---- validation (all three fields required) ----
  const name = oneLine(clean(body.name, 80));
  const email = oneLine(clean(body.email, 254));
  const message = clean(body.message, 4000);
  if (!name || !email || !message || !EMAIL_RE.test(email)) return reply({ ok: false, error: 'invalid' }, 400, h);

  // ---- spam protection ----
  const elapsed = Number(body.elapsed);
  const links = (message.match(/https?:\/\/|www\./gi) ?? []).length;
  if (clean(body.website, 200) || !(elapsed >= 3000) || links > 3) return reply({ ok: false, error: 'spam' }, 400, h);

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (env('TURNSTILE_SECRET')) {
    const form = new FormData();
    form.append('secret', env('TURNSTILE_SECRET'));
    form.append('response', clean(body.turnstile, 2048));
    form.append('remoteip', ip);
    const v = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form })
      .then((r) => r.json()).catch(() => ({ success: false }));
    if (!v.success) return reply({ ok: false, error: 'spam' }, 400, h);
  }

  // ---- rate limiting ----
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const ipHash = await sha256(ip + env('CONTACT_SALT'));
  const hourAgo = new Date(Date.now() - 3600e3).toISOString();
  const dayAgo = new Date(Date.now() - 86400e3).toISOString();
  const count = async (q: any) => { const { count, error } = await q; if (error) throw error; return count ?? 0; };
  try {
    const [ipHour, ipDay, all] = await Promise.all([
      count(db.from('contact_log').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('created_at', hourAgo)),
      count(db.from('contact_log').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('created_at', dayAgo)),
      count(db.from('contact_log').select('id', { count: 'exact', head: true }).gte('created_at', hourAgo)),
    ]);
    if (ipHour >= PER_IP_PER_HOUR || ipDay >= PER_IP_PER_DAY || all >= GLOBAL_PER_HOUR) return reply({ ok: false, error: 'rate' }, 429, h);
    const { error } = await db.from('contact_log').insert({ ip_hash: ipHash });
    if (error) throw error;
  } catch (e) {
    console.error('rate limit check failed', e);
    return reply({ ok: false, error: 'server' }, 500, h);
  }

  // ---- send; succeed only when the e-mail service accepts the message ----
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env('CONTACT_FROM'),
      to: [env('CONTACT_TO')],
      reply_to: email,
      subject: `Millennium Lights — message from ${name}`,
      text: `Name: ${name}\nEmail: ${email}\n\n${message}\n\n— Sent from the Millennium Lights contact form`,
    }),
  }).catch(() => null);
  const out = res ? await res.json().catch(() => ({})) : {};
  if (!res || !res.ok || !out.id) {
    console.error('email service rejected the message', res?.status, out);
    return reply({ ok: false, error: 'send' }, 502, h);
  }
  return reply({ ok: true }, 200, h);
});
