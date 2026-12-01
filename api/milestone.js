// GET /milestone/<n>  (rewritten to /api/milestone?t=<n> in vercel.json)
//
// Serves the normal Millennium Lights page with link-preview metadata for one achieved milestone,
// so Facebook, WhatsApp, X and others show the milestone card without running JavaScript.
// The page itself then opens the map and the milestone celebration.
// - Only achieved milestones get a preview; others return 404 with the home page metadata.
// - Milestone pages are shareable but never indexed (noindex), like individual lightstick pages.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SITE = 'https://bsbarmy.com';
let TEMPLATE = null;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n).toLocaleString('en-US');

function head({ title, description, url, image, imageAlt, w = 1200, h = 630 }) {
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
<meta property="og:image:width" content="${w}">
<meta property="og:image:height" content="${h}">
<meta property="og:image:alt" content="${esc(imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<meta name="twitter:image:alt" content="${esc(imageAlt)}">
<!--SEO:END-->`;
}

async function achieved(t) {
  const base = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  if (!base || !key) throw new Error('Supabase is not configured');
  const r = await fetch(`${base.replace(/\/$/, '')}/rest/v1/rpc/milestones_public`, {
    method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: '{}', signal: AbortSignal.timeout(4000),
  });
  if (!r.ok) throw new Error(`Supabase responded ${r.status}`);
  const d = await r.json();
  return (d && Array.isArray(d.list) ? d.list : []).some((m) => +m.threshold === t);
}

export default async function handler(req, res) {
  const raw = String((req.query && req.query.t) || '');
  const t = /^\d{1,9}$/.test(raw) ? +raw : 0;
  if (!TEMPLATE) TEMPLATE = readFileSync(join(process.cwd(), 'dist', 'index.html'), 'utf8');
  let status = 404;
  if (t > 0) { try { status = (await achieved(t)) ? 200 : 404; } catch (e) { console.error('milestone lookup failed', e); status = 503; } }

  const url = `${SITE}/milestone/${t}`;
  const meta = status === 200
    ? head({
        title: `Millennium Lights | ${fmt(t)} Lights and Counting`,
        description: `${fmt(t)} lights. Look how bright we’re shining! Celebrate with the worldwide Backstreet Boys fandom and light your own lightstick at BSBarmy.com.`,
        url, image: `${SITE}/og/milestone/${t}`,
        imageAlt: `${fmt(t)} lights. Look how bright we’re shining! Blue and white lights glowing across the world map. Millennium Lights, BSBarmy.com`,
      })
    : head({
        title: 'Millennium Lights | Backstreet Boys & BSB Army',
        description: 'Join Backstreet Boys fans around the world. Light a Millennium-blue or white lightstick, share your message and explore the worldwide BSB Army map.',
        url: status === 503 ? url : `${SITE}/`, image: `${SITE}/og-image.jpg`,
        imageAlt: 'Millennium Lights: glowing Millennium-blue and white lights on a midnight-blue globe. Larger than life. Brighter together. BSBarmy.com',
      });
  const html = TEMPLATE
    .replace(/<!--SEO:START-->[\s\S]*?<!--SEO:END-->/, () => meta)
    .replace(/<!--JSONLD:START-->[\s\S]*?<!--JSONLD:END-->/, '');
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex, follow');
  if (status === 200) res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400');
  else if (status === 503) { res.setHeader('Cache-Control', 'no-store'); res.setHeader('Retry-After', '120'); }
  else res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
  res.end(html);
}
