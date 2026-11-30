// The downloadable share image (Standard 1080×1080, Story 1080×1920), drawn on a canvas.
import { BLUE, CONFIG, WHITE } from '../config';
import { cname } from './countries';
import type { LightDetail } from './store';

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
function wrap(g: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number) {
  const words = text.replace(/\s+/g, ' ').split(' '), lines: string[] = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; if (lines.length === maxLines) break; } else line = t; }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…';
  return lines;
}
export async function makeImage(L: LightDetail | null, story: boolean) {
  const Wc = 1080, Hc = story ? 1920 : 1080, c = document.createElement('canvas'); c.width = Wc; c.height = Hc; const g = c.getContext('2d')!;
  try { await document.fonts.load('300 40px Manrope'); await document.fonts.load('500 40px Manrope'); } catch { /* fallback font */ }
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
    g.fillStyle = '#F0F3FA'; g.font = `400 ${story ? 44 : 34}px Manrope, sans-serif`;
    for (const l of wrap(g, '“' + L.msg + '”', Wc - 200, story ? 6 : 3)) { g.fillText(l, Wc / 2, y); y += story ? 62 : 48; }
    g.fillStyle = '#92A9CF'; g.font = `400 ${story ? 32 : 26}px Manrope, sans-serif`;
    g.fillText([L.name || 'A BSB Army fan', cname(L.country)].join(' · '), Wc / 2, y + 10);
  } else {
    g.fillStyle = '#F0F3FA'; g.font = `400 ${story ? 44 : 36}px Manrope, sans-serif`; g.fillText('Light your lightstick with the BSB Army', Wc / 2, y);
  }
  g.fillStyle = '#F0F3FA'; g.font = `400 ${story ? 46 : 38}px Manrope, sans-serif`; g.fillText('Larger than life. Brighter together.', Wc / 2, Hc - (story ? 230 : 110));
  g.fillStyle = '#62BCFF'; g.font = '500 30px Manrope, sans-serif'; g.fillText('BSBarmy.com', Wc / 2, Hc - (story ? 160 : 58));
  return c;
}
