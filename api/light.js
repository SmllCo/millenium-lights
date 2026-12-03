// GET /light/<id>  (rewritten to /api/light?id=<id> in vercel.json)
//
// Serves the normal Millennium Lights page with metadata for one lightstick, so link
// previews on Facebook, WhatsApp, X, Telegram and Discord show that fan's message without
// running any JavaScript. The page itself then opens the world map on that lightstick.
//
// - Only published lightsticks get a preview; pending ones are indistinguishable from
//   missing ones (404), moderated-out ones return 410.
// - Individual lightstick pages are shareable but never indexed (noindex).
// - Only public fields are used: no tokens, IP data or unpublished messages.
//
// Environment variables (Vercel → Settings → Environment Variables):
//   SUPABASE_URL, SUPABASE_ANON_KEY   — the same public values as in index.html

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SITE = 'https://bsbarmy.com';
let TEMPLATE = null;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Invisible "blank" characters pasted from Instagram etc. become plain spaces (they leave wide gaps otherwise).
const INVIS = /[\u2800\u3164\u115F\u1160\uFFA0\u2000-\u200A\u202F\u205F\u00A0\u0085\u2028\u2029]/g;
// short fingerprint of a card's content: the preview image link changes when the fan edits their light
const fingerprint = (t) => { let x = 2166136261; for (let i = 0; i < t.length; i++) { x ^= t.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(36); };
const clip = (s, n) => {
  const t = String(s ?? '').replace(INVIS, ' ').replace(/[\u200B\u2060\uFEFF\u00AD]/g, '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t;
};
let REGION = null;
try { REGION = new Intl.DisplayNames(['en'], { type: 'region' }); } catch {}
const country = (c) => { if (c === 'XK') return 'Kosovo'; try { return (REGION && REGION.of(c)) || c; } catch { return c; } };

function head({ title, description, url, image, imageAlt }) {
  return `<!--SEO:START-->
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<meta name="robots" content="noindex, follow">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Millennium Lights">
<meta property="og:locale" content="en_US">
<meta property="og:url" content="${esc(url)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:secure_url" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<meta name="twitter:image:alt" content="${esc(imageAlt)}">
<!--SEO:END-->`;
}

async function fetchLight(id) {
  const base = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  if (!base || !key) throw new Error('Supabase is not configured');
  const r = await fetch(`${base.replace(/\/$/, '')}/rest/v1/rpc/lights_by_id`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_ids: [id] }),
    signal: AbortSignal.timeout(4000),
  });
  if (!r.ok) throw new Error(`Supabase responded ${r.status}`);
  const rows = await r.json();
  return Array.isArray(rows) ? rows[0] || null : null;
}

export default async function handler(req, res) {
  const id = String((req.query && req.query.id) || '').toLowerCase();
  if (!TEMPLATE) TEMPLATE = readFileSync(join(process.cwd(), 'dist', 'index.html'), 'utf8');

  let status = 404, d = null;
  if (/^[a-z0-9]{6,16}$/.test(id)) {
    try {
      d = await fetchLight(id);
      status = d && d.status === 'published' ? 200 : d && d.status === 'hidden' ? 410 : 404;
    } catch (e) {
      console.error('light lookup failed', e);
      status = 503;
    }
  }

  const url = `${SITE}/light/${id}`;
  let meta;
  if (status === 200) {
    const name = clip(d.name, 40) || 'A BSB Army fan';
    const where = country(d.country);
    meta = head({
      title: `${name} · ${where} | Millennium Lights`,
      description: clip(`“${d.msg}” — ${name}, ${where}. Light your own lightstick alongside Backstreet Boys fans around the world.`, 200),
      url,
      image: `${SITE}/og/light/${id}?v=${fingerprint([d.color, d.name, d.msg, d.country].join('|'))}`,
      imageAlt: `A glowing ${d.color === 'white' ? 'white' : 'Millennium-blue'} lightstick with a message from a Backstreet Boys fan in ${where}. Millennium Lights, BSBarmy.com`,
    });
  } else {
    meta = head({
      title: status === 503 ? 'Millennium Lights | Backstreet Boys & BSB Army' : 'Lightstick not found | Millennium Lights',
      description: 'Join Backstreet Boys fans around the world. Light a Millennium-blue or white lightstick, share your message and explore the worldwide BSB Army map.',
      url: status === 503 ? url : `${SITE}/`,
      image: `${SITE}/og-image.jpg`,
      imageAlt: 'Millennium Lights: glowing Millennium-blue and white lights on a midnight-blue globe. Larger than life. Brighter together. BSBarmy.com',
    });
  }

  const html = TEMPLATE
    .replace(/<!--SEO:START-->[\s\S]*?<!--SEO:END-->/, () => meta)
    .replace(/<!--JSONLD:START-->[\s\S]*?<!--JSONLD:END-->/, '');   // page-level structured data belongs to the indexable pages only

  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex, follow');
  if (status === 200) res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400');
  else if (status === 503) { res.setHeader('Cache-Control', 'no-store'); res.setHeader('Retry-After', '120'); }
  else res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
  res.end(html);
}
