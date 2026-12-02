// The downloadable share image (Standard 1080×1080, Story 1080×1920), drawn on a canvas.
import { BLUE, CONFIG, WHITE } from '../config';
import { cname } from './countries';
import type { LightDetail, LightPoint } from './store';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { FEAT, loadWorld } from './world';

export const lightLink = (id: string) => CONFIG.SITE + 'light/' + id;

function stickSvg(color: string) {
  const c = color === 'white' ? WHITE : BLUE;
  const grips = [196, 204, 212, 220, 228, 236].map((y) => `<rect x="27" y="${y}" width="26" height="1.4" rx=".7" fill="#56647c" opacity=".35"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 262"><defs>
<linearGradient id="h" x1="0" x2="1"><stop offset="0" stop-color="#8794a8"/><stop offset=".3" stop-color="#f6f8fc"/><stop offset=".55" stop-color="#e2e8f1"/><stop offset="1" stop-color="#6f7b90"/></linearGradient>
<linearGradient id="b" x1="0" x2="1"><stop offset="0" stop-color="${c}" stop-opacity=".7"/><stop offset=".42" stop-color="#ffffff"/><stop offset=".62" stop-color="${c === WHITE ? '#ffffff' : '#bfe4ff'}"/><stop offset="1" stop-color="${c}" stop-opacity=".75"/></linearGradient>
<linearGradient id="t" x1="0" x2="1"><stop offset="0" stop-color="#c9dcf2" stop-opacity=".18"/><stop offset=".45" stop-color="#ffffff" stop-opacity=".28"/><stop offset="1" stop-color="#c9dcf2" stop-opacity=".1"/></linearGradient>
<filter id="f" x="-1.2" y="-.4" width="3.4" height="1.8"><feGaussianBlur stdDeviation="9"/></filter></defs>
<rect x="16" y="6" width="48" height="166" rx="24" fill="${c}" filter="url(#f)" opacity=".95"/>
<rect x="22" y="10" width="36" height="158" rx="18" fill="url(#t)" stroke="#dbe8f7" stroke-opacity=".35"/>
<rect x="22" y="10" width="36" height="158" rx="18" fill="url(#b)"/><rect x="31" y="22" width="5" height="132" rx="2.5" fill="#fff" opacity=".75"/>
<rect x="19" y="166" width="42" height="13" rx="3.5" fill="url(#h)"/><rect x="19" y="171" width="42" height="1" fill="#5d6a80" opacity=".4"/>
<rect x="24" y="178" width="32" height="76" rx="10" fill="url(#h)"/>${grips}
<circle cx="40" cy="187" r="3.6" fill="#dfe6ef" stroke="#7f8ba0" stroke-width="1"/></svg>`;
}
const svgImg = (svg: string) => new Promise<HTMLImageElement | null>((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
/**
 * Text as fans paste it can carry invisible "blank" characters (Braille blank, Hangul filler — common in
 * Instagram bios), zero-width marks or line separators. Canvas draws them as wide empty gaps that throw
 * the centred lines off, so they become ordinary spaces before measuring.
 */
export const cleanText = (t: string) => String(t || '')
  .replace(/[\u2800\u3164\u115F\u1160\uFFA0\u2000-\u200A\u202F\u205F\u00A0\u0085\u2028\u2029]/g, ' ')
  .replace(/[\u200B\u2060\uFEFF\u00AD]/g, '')
  .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
  .replace(/\s+/g, ' ').trim();
function wrap(g: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number) {
  const words = cleanText(text).split(' '), lines: string[] = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; if (lines.length === maxLines) break; } else line = t; }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…';
  return lines;
}
/** Wraps, and if a line still doesn't fit (a very long word, or the font changed), steps the size down. */
function fitWrap(g: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number, weight: number, px: number) {
  for (let size = px; ; size -= 2) {
    g.font = `${weight} ${size}px Manrope, sans-serif`;
    const lines = wrap(g, text, maxW, maxLines);
    if (size <= px * .7 || lines.every((l) => g.measureText(l).width <= maxW)) return { lines, size };
  }
}
export async function makeImage(L: LightDetail | null, story: boolean) {
  const Wc = 1080, Hc = story ? 1920 : 1080, c = document.createElement('canvas'); c.width = Wc; c.height = Hc; const g = c.getContext('2d')!;
  try { await Promise.all(['300', '400', '500'].map((w) => document.fonts.load(w + ' 40px Manrope'))); } catch { /* fallback font */ }
  const gr = g.createRadialGradient(Wc / 2, Hc * .42, 0, Wc / 2, Hc * .42, Hc * .8); gr.addColorStop(0, '#16233d'); gr.addColorStop(1, '#0B0E1C'); g.fillStyle = gr; g.fillRect(0, 0, Wc, Hc);
  g.strokeStyle = 'rgba(64,86,117,.35)'; g.lineWidth = 2; const ox = Wc / 2, oy = Hc * (story ? .4 : .47), rx = 470, ry = 240;
  g.beginPath(); g.ellipse(ox, oy, rx, ry, 0, 0, 7); g.stroke();
  for (const f of [.33, .66]) { g.beginPath(); g.ellipse(ox, oy, rx * f, ry, 0, 0, 7); g.stroke(); }
  for (const f of [-.5, 0, .5]) { const y = oy + ry * f, w = rx * Math.sqrt(1 - f * f); g.beginPath(); g.moveTo(ox - w, y); g.lineTo(ox + w, y); g.stroke(); }
  g.textAlign = 'center'; g.fillStyle = '#92A9CF'; g.font = '400 26px Manrope, sans-serif';
  const top = story ? 210 : 110;
  g.fillText('B A C K S T R E E T   B O Y S', Wc / 2, top);
  g.fillStyle = '#F0F3FA'; g.font = '300 74px Manrope, sans-serif'; g.fillText('MILLENNIUM LIGHTS', Wc / 2, top + 92);
  const col2 = L && L.color === 'white' ? WHITE : BLUE;
  const sh = story ? 620 : 380, sy = story ? 420 : 250;
  const halo = g.createRadialGradient(Wc / 2, sy + sh * .35, 0, Wc / 2, sy + sh * .35, sh * .75); halo.addColorStop(0, col2 + '88'); halo.addColorStop(1, col2 + '00'); g.fillStyle = halo; g.fillRect(0, sy - 100, Wc, sh + 200);
  const img = await svgImg(stickSvg(L ? L.color : 'blue')); if (img) { const w = sh * 80 / 262; g.drawImage(img, Wc / 2 - w / 2, sy, w, sh); }
  let y = sy + sh + (story ? 110 : 70);
  if (L) {
    g.fillStyle = '#F0F3FA';
    const m = fitWrap(g, '“' + cleanText(L.msg) + '”', Wc - 200, story ? 6 : 3, 400, story ? 44 : 34);
    for (const l of m.lines) { g.fillText(l, Wc / 2, y); y += Math.round(m.size * 1.41); }
    g.fillStyle = '#92A9CF'; g.font = `400 ${story ? 32 : 26}px Manrope, sans-serif`;
    g.fillText([cleanText(L.name) || 'A BSB Army fan', cname(L.country)].join(' · '), Wc / 2, y + 10);
  } else {
    g.fillStyle = '#F0F3FA'; g.font = `400 ${story ? 44 : 36}px Manrope, sans-serif`; g.fillText('Light your lightstick with the BSB Army', Wc / 2, y);
  }
  g.fillStyle = '#F0F3FA'; g.font = `400 ${story ? 46 : 38}px Manrope, sans-serif`; g.fillText('Larger than life. Brighter together.', Wc / 2, Hc - (story ? 230 : 110));
  g.fillStyle = '#62BCFF'; g.font = '500 30px Manrope, sans-serif'; g.fillText('BSBarmy.com', Wc / 2, Hc - (story ? 160 : 58));
  return c;
}

// ---------- Milestone cards ----------
// General card: the outlined world with the real published lights glowing on it, "1,000 lights. Look how bright
// we’re shining!", "Thank you, BSB Army." Personal card: the contributor's lightstick in their color with a
// blue-and-white halo, "I lit the 1,000th light!", their public name, place and message.

function glowSprite(color: string) {
  const s = document.createElement('canvas'); s.width = s.height = 64; const g = s.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(.12, color); gr.addColorStop(.4, color + '66'); gr.addColorStop(1, color + '00');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return s;
}
async function drawWorld(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, lights: LightPoint[]) {
  try { await Promise.race([loadWorld(), new Promise((r) => setTimeout(r, 3000))]); } catch { /* outline is optional */ }
  const proj = geoNaturalEarth1().fitExtent([[x, y], [x + w, y + h]], { type: 'Sphere' } as any);
  const path = geoPath(proj, g);
  g.save();
  // the globe's soft edge and graticule-free outline, like the site's map
  g.beginPath(); path({ type: 'Sphere' } as any); g.fillStyle = 'rgba(22,35,61,.55)'; g.fill();
  g.strokeStyle = 'rgba(146,169,207,.28)'; g.lineWidth = 2; g.stroke();
  if (FEAT.size) {
    g.beginPath(); for (const f of FEAT.values()) path(f.geo);
    g.fillStyle = 'rgba(64,86,117,.32)'; g.fill(); g.strokeStyle = 'rgba(146,169,207,.38)'; g.lineWidth = 1.2; g.stroke();
  }
  g.globalCompositeOperation = 'lighter';
  const spr = { blue: glowSprite(BLUE), white: glowSprite('#e9f3ff') };
  const pts = lights.length > 6000 ? lights.filter((_, i) => i % Math.ceil(lights.length / 6000) === 0) : lights;
  const r = pts.length > 2000 ? 14 : pts.length > 400 ? 20 : 26;
  for (const L of pts) {
    const p = proj([L.lon, L.lat]); if (!p) continue;
    g.drawImage(L.color === 'white' ? spr.white : spr.blue, p[0] - r, p[1] - r, r * 2, r * 2);
  }
  g.restore();
}
function cardBase(story: boolean) {
  const Wc = 1080, Hc = story ? 1920 : 1080, c = document.createElement('canvas'); c.width = Wc; c.height = Hc; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(Wc / 2, Hc * .45, 0, Wc / 2, Hc * .45, Hc * .8); gr.addColorStop(0, '#16233d'); gr.addColorStop(1, '#0B0E1C');
  g.fillStyle = gr; g.fillRect(0, 0, Wc, Hc);
  // subtle illuminated particles
  const r = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(${r() > .5 ? '98,188,255' : '233,243,255'},${.08 + r() * .25})`; g.beginPath(); g.arc(r() * Wc, r() * Hc, 1 + r() * 2.2, 0, 7); g.fill(); }
  g.textAlign = 'center';
  return { c, g, Wc, Hc };
}
function brand(g: CanvasRenderingContext2D, Wc: number, top: number) {
  g.fillStyle = '#92A9CF'; g.font = '400 26px Manrope, sans-serif'; g.fillText('B A C K S T R E E T   B O Y S', Wc / 2, top);
  g.fillStyle = '#F0F3FA'; g.font = '300 74px Manrope, sans-serif'; g.fillText('MILLENNIUM LIGHTS', Wc / 2, top + 92);
}
function footer(g: CanvasRenderingContext2D, Wc: number, Hc: number, story: boolean) {
  g.fillStyle = '#F0F3FA'; g.font = `400 ${story ? 46 : 38}px Manrope, sans-serif`; g.fillText('Larger than life. Brighter together.', Wc / 2, Hc - (story ? 300 : 110));
  g.fillStyle = '#62BCFF'; g.font = '500 30px Manrope, sans-serif'; g.fillText('BSBarmy.com', Wc / 2, Hc - (story ? 235 : 58));
}
async function fontsReady() { try { await document.fonts.load('300 40px Manrope'); await document.fonts.load('400 40px Manrope'); await document.fonts.load('500 40px Manrope'); } catch { /* fallback font */ } }

/** Community card for a milestone (Stories keep everything inside Instagram's safe area: 250 px top and bottom). */
export async function makeMilestoneImage(t: number, story: boolean, lights: LightPoint[]) {
  await fontsReady();
  const { c, g, Wc, Hc } = cardBase(story);
  const top = story ? 330 : 105;
  brand(g, Wc, top);
  const mapY = story ? 560 : 245, mapH = story ? 520 : 430;
  await drawWorld(g, 50, mapY, Wc - 100, mapH, lights);
  let y = mapY + mapH + (story ? 130 : 78);
  g.fillStyle = '#F0F3FA'; g.font = `400 ${story ? 84 : 66}px Manrope, sans-serif`; g.fillText(`${t.toLocaleString('en-US')} lights.`, Wc / 2, y);
  y += story ? 78 : 58;
  g.fillStyle = '#D5E3F8'; g.font = `300 ${story ? 50 : 40}px Manrope, sans-serif`; g.fillText('Look how bright we’re shining!', Wc / 2, y);
  y += story ? 92 : 62;
  g.fillStyle = '#92A9CF'; g.font = `400 ${story ? 36 : 28}px Manrope, sans-serif`; g.fillText('Thank you, BSB Army.', Wc / 2, y);
  footer(g, Wc, Hc, story);
  return c;
}

/** Personal card for the fan whose lightstick reached the milestone. Only public, approved fields are used. */
export async function makeMilestoneContributorImage(t: number, story: boolean, L: LightDetail) {
  await fontsReady();
  const { c, g, Wc, Hc } = cardBase(story);
  const top = story ? 330 : 105;
  const sh = story ? 540 : 320, sy = story ? 600 : 262, cy = sy + sh * .33;
  // blue-and-white milestone halo around the fan's own lightstick (drawn first, so the titles stay crisp)
  for (const [cc, rr] of [[BLUE, .9], [WHITE, .55]] as [string, number][]) {
    const halo = g.createRadialGradient(Wc / 2, cy, 0, Wc / 2, cy, sh * rr);
    halo.addColorStop(0, cc + '55'); halo.addColorStop(1, cc + '00'); g.fillStyle = halo; g.fillRect(0, 0, Wc, Hc);
  }
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(233,243,255,.32)'; g.beginPath(); g.arc(Wc / 2, cy, sh * .4, 0, 7); g.stroke();
  g.strokeStyle = 'rgba(98,188,255,.26)'; g.beginPath(); g.arc(Wc / 2, cy, sh * .5, 0, 7); g.stroke();
  brand(g, Wc, top);
  const img = await svgImg(stickSvg(L.color)); if (img) { const w = sh * 80 / 262; g.drawImage(img, Wc / 2 - w / 2, sy, w, sh); }
  let y = sy + sh + (story ? 120 : 70);
  g.fillStyle = '#F0F3FA'; g.font = `400 ${story ? 70 : 54}px Manrope, sans-serif`; g.fillText(`I lit the ${ordinalText(t)} light!`, Wc / 2, y);
  y += story ? 90 : 62;
  if (L.msg) {
    g.fillStyle = '#D5E3F8';
    const m = fitWrap(g, '“' + cleanText(L.msg) + '”', Wc - 200, story ? 4 : 2, 300, story ? 40 : 30);
    for (const l of m.lines) { g.fillText(l, Wc / 2, y); y += Math.round(m.size * 1.4); }
  }
  g.fillStyle = '#92A9CF'; g.font = `400 ${story ? 32 : 26}px Manrope, sans-serif`;
  g.fillText([cleanText(L.name) || 'A BSB Army fan', [cleanText(L.city), cname(L.country)].filter(Boolean).join(', ')].join(' · '), Wc / 2, y + 8);
  footer(g, Wc, Hc, story);
  return c;
}
function ordinalText(n: number) {
  const r100 = n % 100, r10 = n % 10;
  return n.toLocaleString('en-US') + (r100 >= 11 && r100 <= 13 ? 'th' : r10 === 1 ? 'st' : r10 === 2 ? 'nd' : r10 === 3 ? 'rd' : 'th');
}

// ---------- Top countries card ----------
export type CountryRow = { code: string; name: string; count: number };
export async function makeCountriesImage(rows: CountryRow[], total: number, countries: number, day: boolean, story: boolean) {
  await fontsReady();
  const { c, g, Wc, Hc } = cardBase(story);
  const top = story ? 330 : 100;
  brand(g, Wc, top);
  let y = top + (story ? 190 : 160);
  g.fillStyle = '#D5E3F8'; g.font = `300 ${story ? 42 : 36}px Manrope, sans-serif`; g.fillText('Where the Millennium Lights shine brightest', Wc / 2, y);
  y += story ? 58 : 44;
  g.fillStyle = '#92A9CF'; g.font = `400 ${story ? 30 : 24}px Manrope, sans-serif`;
  const when = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  g.fillText(day ? `Last 24 hours · ${when}` : `Top countries · ${when}`, Wc / 2, y);
  y += story ? 80 : 66;
  const list = rows.slice(0, 10), rowH = story ? 84 : 50, x0 = 120, x1 = Wc - 120, max = list[0]?.count || 1;
  list.forEach((r, i) => {
    const cy = y + i * rowH;
    const barW = Math.max(8, ((x1 - x0) * .62) * (r.count / max));
    const gr = g.createLinearGradient(x0 + 300, 0, x0 + 300 + barW, 0); gr.addColorStop(0, 'rgba(98,188,255,.55)'); gr.addColorStop(1, 'rgba(245,250,255,.75)');
    g.textAlign = 'left';
    g.fillStyle = i < 3 ? '#F0F3FA' : '#92A9CF'; g.font = `500 ${story ? 34 : 26}px Manrope, sans-serif`; g.fillText(String(i + 1), x0, cy);
    g.fillStyle = '#F0F3FA'; g.font = `400 ${story ? 36 : 28}px Manrope, sans-serif`;
    let nm = r.name; while (g.measureText(nm).width > 250 && nm.length > 4) nm = nm.slice(0, -2) + '…';
    g.fillText(nm, x0 + 58, cy);
    g.fillStyle = gr; g.beginPath(); (g as any).roundRect ? (g as any).roundRect(x0 + 310, cy - (story ? 22 : 17), barW * .78, story ? 18 : 14, 9) : g.rect(x0 + 310, cy - 17, barW * .78, 14); g.fill();
    g.textAlign = 'right'; g.fillStyle = '#D5E3F8'; g.font = `400 ${story ? 32 : 25}px Manrope, sans-serif`; g.fillText(r.count.toLocaleString('en-US'), x1, cy);
  });
  g.textAlign = 'center';
  y += list.length * rowH + (story ? 50 : 22);
  g.fillStyle = '#92A9CF'; g.font = `400 ${story ? 30 : 24}px Manrope, sans-serif`;
  g.fillText(`${total.toLocaleString('en-US')} lightsticks · ${countries.toLocaleString('en-US')} countries`, Wc / 2, y);
  footer(g, Wc, Hc, story);
  return c;
}
