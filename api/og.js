// GET /og/light/<id>  (rewritten to /api/og?id=<id> in vercel.json)
//
// Draws the 1200 × 630 share image for one published lightstick: Millennium Lights
// branding, the illuminated lightstick, the fan's approved message, their country,
// "Larger than life. Brighter together." and BSBarmy.com.
// Anything unexpected (unknown or unpublished light, backend or font problem) falls back
// to the standard /og-image.jpg so a link preview always has an image.

import { ImageResponse } from '@vercel/og';

export const config = { runtime: 'edge' };

const SITE = 'https://bsbarmy.com';
const BLUE = '#62BCFF', WHITE = '#F5FAFF';

let REGION = null;
try { REGION = new Intl.DisplayNames(['en'], { type: 'region' }); } catch {}
const country = (c) => { if (c === 'XK') return 'Kosovo'; try { return (REGION && REGION.of(c)) || c; } catch { return c; } };
// Invisible "blank" characters pasted from Instagram etc. become plain spaces (they leave wide gaps otherwise).
const INVIS = /[\u2800\u3164\u115F\u1160\uFFA0\u2000-\u200A\u202F\u205F\u00A0\u0085\u2028\u2029]/g;
const clip = (s, n) => {
  const t = String(s ?? '').replace(INVIS, ' ').replace(/[\u200B\u2060\uFEFF\u00AD]/g, '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t;
};

// tiny element helper (no JSX needed)
const h = (style, children) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children } });

// Only the fonts a card needs: Manrope latin in three weights always, the extra alphabets only when the
// fan's text uses them (each font is parsed on every render, so fewer fonts = much less CPU).
const BASE_FONTS = [['manrope-latin-300-normal.woff', 300], ['manrope-latin-400-normal.woff', 400], ['manrope-latin-500-normal.woff', 500]];
const EXTRA_FONTS = [
  [/[\u0100-\u024F\u1E00-\u1EFF]/, ['manrope-latin-ext-400-normal.woff', 400]],
  [/[\u0400-\u04FF]/, ['manrope-cyrillic-400-normal.woff', 400]],
  [/[\u0370-\u03FF]/, ['manrope-greek-400-normal.woff', 400]],
];
const FONT_CACHE = new Map();
async function font([file, weight]) {
  if (FONT_CACHE.has(file)) return FONT_CACHE.get(file);
  for (const base of ['https://cdn.jsdelivr.net/npm/@fontsource/manrope@5/files/', 'https://unpkg.com/@fontsource/manrope@5/files/']) {
    try {
      const r = await fetch(base + file);
      if (r.ok) { const f = { name: 'Manrope', data: await r.arrayBuffer(), weight, style: 'normal' }; FONT_CACHE.set(file, f); return f; }
    } catch {}
  }
  return null;
}
async function fonts(text = '') {
  const want = [...BASE_FONTS, ...EXTRA_FONTS.filter(([re]) => re.test(text)).map(([, f]) => f)];
  const list = (await Promise.all(want.map(font))).filter(Boolean);
  if (!list.length) throw new Error('fonts unavailable');
  return list;
}

// The background with the glowing lightstick is the same on every card and the costliest part to draw
// (blurred glow, big gradients), so it's a ready-made picture: public/og-bg-blue.jpg and og-bg-white.jpg.
const BG = {};
async function background(color) {
  const k = color === 'white' ? 'white' : 'blue';
  if (BG[k]) return BG[k];
  const r = await fetch(`${SITE}/og-bg-${k}.jpg`);
  if (!r.ok) return null;
  return (BG[k] = await r.arrayBuffer());
}

async function fetchLight(id) {
  const base = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  if (!base || !key) return null;
  const r = await fetch(`${base.replace(/\/$/, '')}/rest/v1/rpc/lights_by_id`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_ids: [id] }),
  });
  if (!r.ok) return null;
  const rows = await r.json();
  const d = Array.isArray(rows) ? rows[0] : null;
  return d && d.status === 'published' ? d : null;
}

function stick(color) {
  const c = color === 'white' ? WHITE : BLUE;
  const glow = color === 'white' ? 'rgba(233,243,255,.55)' : 'rgba(98,188,255,.55)';
  const silver = 'linear-gradient(90deg, #8794a8 0%, #f6f8fc 30%, #e2e8f1 55%, #6f7b90 100%)';
  return h({ position: 'relative', width: 300, height: 560, alignItems: 'center', justifyContent: 'center', flexDirection: 'column' }, [
    h({ position: 'absolute', top: 10, left: 0, width: 300, height: 380, borderRadius: 190,
        backgroundImage: `radial-gradient(circle at 50% 50%, ${glow} 0%, rgba(11,14,28,0) 68%)` }, []),
    h({ width: 92, height: 330, borderRadius: 46, marginTop: 20,
        backgroundImage: `linear-gradient(90deg, ${c} 0%, #ffffff 42%, ${color === 'white' ? '#ffffff' : '#bfe4ff'} 62%, ${c} 100%)`,
        boxShadow: `0 0 60px 18px ${glow}` }, []),
    h({ width: 106, height: 28, borderRadius: 8, backgroundImage: silver }, []),
    h({ width: 80, height: 150, borderRadius: 20, backgroundImage: silver, marginTop: -2 }, []),
  ]);
}

async function milestoneAchieved(t) {
  const base = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  if (!base || !key) return false;
  const r = await fetch(`${base.replace(/\/$/, '')}/rest/v1/rpc/milestones_public`, {
    method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: '{}',
  });
  if (!r.ok) return false;
  const d = await r.json();
  return (d && Array.isArray(d.list) ? d.list : []).some((m) => +m.threshold === t);
}

// Milestone preview card (1200 × 630): the same identity as the shareable milestone cards — branding,
// a field of blue and white lights, "1,000 lights. Look how bright we’re shining!", "Thank you, BSB Army."
function milestoneTree(t) {
  let s = t % 9973 || 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const dots = [];
  for (let i = 0; i < 70; i++) {
    const white = rnd() < .33, r = 3 + rnd() * 4;
    const x = 40 + rnd() * 1120, y = 250 + Math.pow(rnd(), .8) * 110 * (rnd() < .5 ? -1 : 1);
    dots.push(h({ position: 'absolute', left: x, top: y, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: '#ffffff',
      boxShadow: `0 0 ${10 + r * 3}px ${3 + r}px ${white ? 'rgba(233,243,255,.8)' : 'rgba(98,188,255,.85)'}` }, []));
  }
  return h({ width: 1200, height: 630, position: 'relative', backgroundColor: '#0B0E1C', fontFamily: 'Manrope', color: '#F0F3FA',
      backgroundImage: 'radial-gradient(circle at 50% 46%, #1b2d52 0%, #111b30 42%, #0B0E1C 80%)', flexDirection: 'column', alignItems: 'center' }, [
    h({ position: 'absolute', left: 90, top: 150, width: 1020, height: 260, borderRadius: 520, border: '2px solid rgba(146,169,207,.22)' }, []),
    ...dots,
    h({ fontSize: 18, letterSpacing: 7, color: '#92A9CF', marginTop: 46 }, 'BACKSTREET BOYS'),
    h({ fontSize: 44, fontWeight: 300, letterSpacing: 4, marginTop: 6 }, 'MILLENNIUM LIGHTS'),
    h({ flexDirection: 'column', alignItems: 'center', marginTop: 'auto', marginBottom: 34 }, [
      h({ fontSize: 64, fontWeight: 400 }, `${t.toLocaleString('en-US')} lights.`),
      h({ fontSize: 34, fontWeight: 300, color: '#D5E3F8', marginTop: 2 }, 'Look how bright we’re shining!'),
      h({ fontSize: 22, color: '#92A9CF', marginTop: 14 }, 'Thank you, BSB Army.  ·  Larger than life. Brighter together.  ·  BSBarmy.com'),
    ]),
  ]);
}

export default async function handler(req) {
  const fallback = () => Response.redirect(`${SITE}/og-image.jpg`, 302);
  try {
    const m = new URL(req.url).searchParams.get('m');
    if (m != null) {
      const t = /^\d{1,9}$/.test(m) ? +m : 0;
      if (!t || !(await milestoneAchieved(t))) return fallback();
      return new ImageResponse(milestoneTree(t), {
        width: 1200, height: 630, fonts: await fonts(),
        headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800' },
      });
    }
    const id = (new URL(req.url).searchParams.get('id') || '').toLowerCase();
    if (!/^[a-z0-9]{6,16}$/.test(id)) return fallback();
    const d = await fetchLight(id);
    if (!d) return fallback();
    const msg = clip(d.msg, 170), name = clip(d.name, 40) || 'A BSB Army fan', where = country(d.country);
    const size = msg.length > 120 ? 34 : msg.length > 70 ? 40 : 46;

    const text = `${msg} ${name} ${where}`;
    const bg = await background(d.color);
    const words = h({ flexDirection: 'column', flex: 1, marginLeft: 40, height: 520, justifyContent: 'space-between' }, [
      h({ flexDirection: 'column' }, [
        h({ fontSize: 18, letterSpacing: 7, color: '#92A9CF' }, 'BACKSTREET BOYS'),
        h({ fontSize: 52, fontWeight: 300, letterSpacing: 4, marginTop: 8 }, 'MILLENNIUM LIGHTS'),
      ]),
      h({ flexDirection: 'column' }, [
        h({ fontSize: size, fontWeight: 400, lineHeight: 1.3 }, `“${msg}”`),
        h({ fontSize: 26, color: '#92A9CF', marginTop: 18 }, `${name} · ${where}`),
      ]),
      h({ justifyContent: 'space-between', alignItems: 'flex-end' }, [
        h({ fontSize: 26 }, 'Larger than life. Brighter together.'),
        h({ fontSize: 24, fontWeight: 500, color: '#D5E3F8' }, 'BSBarmy.com'),
      ]),
    ]);
    const tree = bg
      ? h({ width: 1200, height: 630, position: 'relative', fontFamily: 'Manrope', color: '#F0F3FA', padding: '0 70px 0 50px', alignItems: 'center' }, [
          { type: 'img', props: { src: bg, width: 1200, height: 630, style: { position: 'absolute', left: 0, top: 0 } } },
          h({ width: 300, height: 560 }, []),   // where the lightstick is in the picture
          words,
        ])
      : h({ width: 1200, height: 630, backgroundColor: '#0B0E1C', fontFamily: 'Manrope', color: '#F0F3FA',   // picture unavailable: draw it
          backgroundImage: 'radial-gradient(circle at 26% 45%, #17284a 0%, #0f1830 40%, #0B0E1C 78%)', padding: '0 70px 0 50px', alignItems: 'center' }, [stick(d.color), words]);

    // The link carries ?v=<fingerprint of the card's content> (see api/light.js), so a card can be kept for a long
    // time: if the fan edits their light, the link changes and a new card is drawn.
    const versioned = new URL(req.url).searchParams.has('v');
    return new ImageResponse(tree, {
      width: 1200, height: 630, fonts: await fonts(text), emoji: 'twemoji',
      headers: { 'Cache-Control': versioned ? 'public, max-age=86400, s-maxage=31536000, stale-while-revalidate=31536000, immutable'
                                            : 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800' },
    });
  } catch (e) {
    console.error('og image failed', e);
    return fallback();
  }
}
