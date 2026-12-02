// Christmas Easter egg: now and then a small silver-white sleigh with three reindeer crosses the globe,
// leaving a fading trail of Millennium-blue and white sparkles. Tap it for a festive message.
//
// It's a separate, temporary drawing layer above the map (like the milestone wave). Nothing is stored or
// counted: lights, counters, countries, milestones and map clicks are untouched. Settings in SANTA
// (src/config.ts): dates, rhythm, speed, size, kill switch. Test: bsbarmy.com/?santa=now
import { useEffect, useRef, useState } from 'react';
import { BLUE, SANTA } from '../config';
import { track } from '../lib/analytics';
import type { ModeName } from '../lib/palette';
import { isMobileWidth, reducedMotion } from '../lib/util';

type Props = {
  mode: ModeName;
  busy: boolean;                                            // e.g. a milestone celebration is playing
  project(lon: number, lat: number): [number, number] | null;
  center(): [number, number] | null;
  zoom(): number;
};

// ---------- when ----------
const forced = () => typeof location !== 'undefined' && new URLSearchParams(location.search).get('santa') === 'now';
export function santaSeason(d = new Date()) {
  if (!SANTA.enabled) return null;
  if (forced()) return 'peak';
  if (d.getMonth() + 1 !== SANTA.month || d.getDate() < SANTA.firstDay || d.getDate() > SANTA.lastDay) return null;
  return SANTA.peakDays.includes(d.getDate()) ? 'peak' : 'normal';
}
const between = ([a, b]: number[]) => a + Math.random() * (b - a);

// ---------- where: great circles ----------
const R = Math.PI / 180;
type V = [number, number, number];
const vec = (lon: number, lat: number): V => [Math.cos(lat * R) * Math.cos(lon * R), Math.cos(lat * R) * Math.sin(lon * R), Math.sin(lat * R)];
const ll = (v: V): [number, number] => [Math.atan2(v[1], v[0]) / R, Math.asin(Math.max(-1, Math.min(1, v[2]))) / R];
const angle = (a: V, b: V) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
function slerp(a: V, b: V, f: number): V {
  const w = angle(a, b); if (w < 1e-6) return a;
  const s = Math.sin(w), k1 = Math.sin((1 - f) * w) / s, k2 = Math.sin(f * w) / s;
  return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2];
}
/** The point `dist` degrees away from (lon, lat) in direction `bearing`. */
function dest(lon: number, lat: number, bearing: number, dist: number): [number, number] {
  const p1 = lat * R, l1 = lon * R, b = bearing * R, d = dist * R;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [((l2 / R + 540) % 360) - 180, Math.max(-75, Math.min(78, p2 / R))];
}
// Places with many fans: a crossing passes over one of them when it's in view.
const FAN_CITIES: [number, number][] = [
  [-99.13, 19.43], [-77.04, -12.05], [-46.63, -23.55], [-70.65, -33.45], [-58.38, -34.6], [-74.07, 4.71], [-78.47, -.18],
  [-100.31, 25.67], [-3.7, 40.42], [12.5, 41.9], [13.4, 52.52], [-.13, 51.5], [2.35, 48.86], [-79.38, 43.65], [-74, 40.71],
  [-118.24, 34.05], [120.98, 14.6], [139.69, 35.69], [151.21, -33.87], [18.42, -33.92], [18.07, 59.33], [24.5, 58.38],
];
type Route = { pts: V[]; total: number; seg: number[] };
function makeRoute(c: [number, number]): Route {
  const b = Math.random() * 360;
  const start = dest(c[0], c[1], b, 88), end = dest(c[0], c[1], b + 180 + (Math.random() - .5) * 70, 88);   // just beyond the horizon
  const near = FAN_CITIES.filter(([lon, lat]) => angle(vec(lon, lat), vec(c[0], c[1])) < 45 * R);
  const via = near.length ? near[Math.floor(Math.random() * near.length)] : dest(c[0], c[1], b + 90, 15 * Math.random());
  const pts = [vec(...start), vec(...via), vec(...end)];
  const seg = [angle(pts[0], pts[1]), angle(pts[1], pts[2])];
  return { pts, seg, total: seg[0] + seg[1] };
}
function along(r: Route, f: number): [number, number] {
  let d = f * r.total;
  if (d <= r.seg[0]) return ll(slerp(r.pts[0], r.pts[1], r.seg[0] ? d / r.seg[0] : 0));
  d -= r.seg[0]; return ll(slerp(r.pts[1], r.pts[2], r.seg[1] ? Math.min(1, d / r.seg[1]) : 1));
}

// ---------- the sleigh, drawn once into small images (two gallop frames) ----------
const SW = 200, SH = 100, K = 2;   // sprite size in drawing units, and its pixel density
export function sleigh(frame: 0 | 1, outline: boolean) {   // exported for visual checks
  const c = document.createElement('canvas'); c.width = SW * K; c.height = SH * K;
  const g = c.getContext('2d')!; g.scale(K, K); g.translate(SW / 2, SH / 2);
  const shapes = () => {
    g.beginPath();
    // runner with a curled front, and two struts
    g.moveTo(-88, 20); g.lineTo(-42, 20); g.quadraticCurveTo(-33, 20, -33, 13); g.quadraticCurveTo(-33, 9, -37, 10);
    g.moveTo(-78, 20); g.lineTo(-78, 12); g.moveTo(-52, 20); g.lineTo(-52, 12);
    // reins from Santa's hands to the lead reindeer, and the harness line
    g.moveTo(-46, -17); g.quadraticCurveTo(10, -3, 70, -8);
    g.moveTo(-37, -1); g.lineTo(62, -1);
    g.stroke();
    // sleigh body
    g.beginPath();
    g.moveTo(-89, 12); g.lineTo(-89, -2); g.quadraticCurveTo(-89, -7, -84, -7); g.lineTo(-64, -7); g.lineTo(-58, 1); g.lineTo(-46, 1);
    g.quadraticCurveTo(-39, 1, -39, -5); g.quadraticCurveTo(-37, -11, -32, -9); g.quadraticCurveTo(-34, -3, -36, 4); g.quadraticCurveTo(-40, 12, -52, 12); g.closePath();
    g.fill();
    // the sack, bulging behind Santa, tied at the top
    g.beginPath(); g.moveTo(-87, -6); g.bezierCurveTo(-92, -14, -89, -24, -81, -25); g.bezierCurveTo(-75, -25, -71, -19, -72, -12);
    g.bezierCurveTo(-72, -9, -73, -7, -75, -6); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-81, -25); g.lineTo(-84, -29); g.moveTo(-81, -25); g.lineTo(-78, -29.5); g.stroke();
    // Santa in profile, leaning into the ride: coat with a round belly…
    g.beginPath(); g.moveTo(-73, -5); g.bezierCurveTo(-76, -15, -72, -24, -64, -26.5); g.lineTo(-58.5, -26.5);
    g.bezierCurveTo(-52, -24, -49.5, -15, -52, -7.5); g.lineTo(-54, -5); g.closePath(); g.fill();
    // …head, nose, and a long beard flowing down over the chest
    g.beginPath(); g.arc(-60.5, -31, 4.4, 0, 7); g.fill();
    g.beginPath(); g.arc(-55.9, -31.4, 1.3, 0, 7); g.fill();
    g.beginPath(); g.moveTo(-64, -30); g.bezierCurveTo(-63, -23, -58, -18.5, -52.5, -20); g.bezierCurveTo(-54.5, -23, -55.5, -27, -56.5, -30.5); g.closePath(); g.fill();
    // stocking cap: fur band, the cap flopping back, and the pom-pom
    g.beginPath(); g.ellipse(-60.8, -34.6, 5.8, 1.9, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(-55.5, -35.5); g.bezierCurveTo(-56.5, -41.5, -63, -44.5, -69, -41.5); g.bezierCurveTo(-73, -39.5, -75.5, -36.5, -77.5, -33.5);
    g.bezierCurveTo(-73.5, -36.5, -70, -38, -66.3, -35.5); g.closePath(); g.fill();
    g.beginPath(); g.arc(-78, -33, 2.1, 0, 7); g.fill();
    // arm reaching forward, a mitten holding the reins
    g.save(); g.lineWidth = 3.4; g.beginPath(); g.moveTo(-60, -22.5); g.quadraticCurveTo(-54, -19, -47.5, -17.5); g.stroke(); g.restore();
    g.beginPath(); g.arc(-46.8, -17.3, 2.1, 0, 7); g.fill();
    // three reindeer
    for (const [i, x] of [-12, 22, 56].entries()) {
      const f = (frame + i) % 2;
      g.beginPath(); g.ellipse(x, -2, 11, 4.6, 0, 0, 7); g.fill();
      g.beginPath(); g.ellipse(x + 16.5, -12.5, 4.4, 2.4, .35, 0, 7); g.fill();
      g.beginPath();
      g.moveTo(x + 8, -4); g.lineTo(x + 14, -11);                                      // neck
      g.moveTo(x + 13.5, -14); g.lineTo(x + 10, -22); g.moveTo(x + 11.8, -18); g.lineTo(x + 7, -20.5);   // antlers
      g.moveTo(x + 15.5, -14); g.lineTo(x + 17, -22.5); g.moveTo(x + 16.2, -18.5); g.lineTo(x + 20, -20.5);
      g.moveTo(x - 10.5, -4); g.lineTo(x - 14, -7);                                    // tail
      const legs = f ? [[7, 2, 16, 8], [5, 2, 13, 10], [-7, 2, -16, 7], [-5, 2, -13, 9]]   // stretched
                     : [[7, 2, 5, 10], [5, 2, 9, 9], [-7, 2, -4, 10], [-5, 2, -9, 9]];    // tucked
      for (const [a, b, cx, d] of legs) { g.moveTo(x + a, b); g.lineTo(x + cx, d); }
      g.stroke();
    }
  };
  // silver-white everywhere; on the brighter day/dawn maps a soft navy shadow underneath adds separation
  const silver = g.createLinearGradient(0, -SH / 2, 0, SH / 2);
  silver.addColorStop(0, '#F7FBFF'); silver.addColorStop(1, '#C8D6EA');
  g.lineCap = 'round'; g.lineJoin = 'round'; g.fillStyle = silver; g.strokeStyle = silver; g.lineWidth = 1.6;
  if (outline) { g.shadowColor = 'rgba(10,20,44,.75)'; g.shadowBlur = 5; g.shadowOffsetY = 1; shapes(); g.shadowOffsetY = 0; }
  g.shadowColor = 'rgba(98,188,255,.95)'; g.shadowBlur = 9; shapes();
  g.shadowBlur = 0; shapes();
  // fine cut-out details so it reads as Santa, not a blob: belt, the edge of the fur band, the beard's edge
  g.globalCompositeOperation = 'destination-out'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(-73.6, -5); g.bezierCurveTo(-76.6, -15, -72.6, -24.5, -64.3, -27.2); g.stroke();   // Santa's back vs the sack
  g.lineWidth = 1.1;
  g.beginPath(); g.moveTo(-73.5, -11.5); g.quadraticCurveTo(-63, -13.5, -51.6, -11.5); g.stroke();
  g.lineWidth = .8;
  g.beginPath(); g.moveTo(-66.8, -36.4); g.quadraticCurveTo(-61, -37.3, -55.2, -36.4); g.stroke();
  g.beginPath(); g.moveTo(-64.3, -29.5); g.bezierCurveTo(-63.3, -23.5, -59, -19.6, -53.4, -20.6); g.stroke();
  g.globalCompositeOperation = 'source-over';
  // the lead reindeer's nose: a tiny Millennium-blue glow
  g.shadowColor = BLUE; g.shadowBlur = 6; g.fillStyle = BLUE; g.beginPath(); g.arc(77, -11, 1.6, 0, 7); g.fill();
  return c;
}
function spark(color: string) {
  const s = document.createElement('canvas'); s.width = s.height = 32; const g = s.getContext('2d')!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, '#FFFFFF'); gr.addColorStop(.18, color); gr.addColorStop(.5, color + '55'); gr.addColorStop(1, color + '00');
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return s;
}

type Spark = { lon: number; lat: number; dx: number; dy: number; vx: number; vy: number; age: number; life: number; size: number; white: boolean; ph: number };

export function Santa({ mode, busy, project, center, zoom }: Props) {
  const cv = useRef<HTMLCanvasElement>(null);
  const hit = useRef<HTMLButtonElement>(null);
  const at = useRef<[number, number] | null>(null);          // Santa's screen position, for the message
  const live = useRef({ mode, busy, project, center, zoom }); live.current = { mode, busy, project, center, zoom };
  const [msg, setMsg] = useState<{ x: number; y: number } | null>(null);
  const [on, setOn] = useState(false);   // browser only: the pre-rendered pages never include it

  useEffect(() => { setOn(!!santaSeason()); }, []);
  useEffect(() => {
    if (!on) return;
    const reduced = reducedMotion();
    let timer = 0, raf = 0, stopped = false, first = true;
    const sprites: Record<string, HTMLCanvasElement> = {};
    const img = (f: 0 | 1, o: boolean) => (sprites[`${f}${o}`] ||= sleigh(f, o));
    const sparks = { b: spark(BLUE), w: spark('#EAF4FF') };

    const schedule = () => {
      const season = santaSeason(); if (!season || stopped) return;   // also ends by itself on Dec 26
      const r = SANTA[season];
      const wait = forced() && first ? 2 : between(first ? r.firstAfter : r.every);
      first = false;
      timer = window.setTimeout(appear, wait * 1000);
    };
    const later = (s: number) => { timer = window.setTimeout(appear, s * 1000); };
    const appear = () => {
      if (stopped) return;
      if (document.hidden) { document.addEventListener('visibilitychange', () => later(between([3, 8])), { once: true }); return; }
      const L = live.current, c = L.center();
      if (!c || L.busy || L.zoom() > SANTA.maxZoom) { later(30); return; }   // not now: zoomed into a city, or a celebration
      const season = santaSeason(); if (!season) return;
      fly(Math.round(between(SANTA[season].crossings)), c);
    };

    const fly = (crossings: number, c0: [number, number]) => {
      const c = cv.current!, g = c.getContext('2d')!;
      const dpr = Math.min(2, devicePixelRatio || 1);
      const resize = () => { c.width = innerWidth * dpr; c.height = innerHeight * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); };
      resize(); addEventListener('resize', resize); c.style.display = 'block';
      const scale = (isMobileWidth() ? 64 : 84) / 180 * SANTA.size;
      let route = makeRoute(c0), f = 0, pause = 0, left = crossings - 1, rot = 0, flip = 1, emit = 0;
      let still = reduced ? { t: 0, p: FAN_CITIES.find(([lon, lat]) => live.current.project(lon, lat)) || c0 } : null;
      const parts: Spark[] = [];
      let last = performance.now();

      const end = () => {
        cancelAnimationFrame(raf); removeEventListener('resize', resize);
        g.clearRect(0, 0, innerWidth, innerHeight); c.style.display = 'none';
        if (hit.current) hit.current.style.display = 'none'; at.current = null;
        schedule();
      };
      const step = (now: number) => {
        const dt = Math.min(.05, (now - last) / 1000); last = now;   // a paused tab resumes where it was
        const { project: P, mode: M } = live.current;
        const outline = M === 'day' || M === 'dawn';
        g.clearRect(0, 0, innerWidth, innerHeight);
        let pos: [number, number] | null = null, alpha = SANTA.opacity;

        if (still) {   // reduced motion: no flight, no trail; it fades in over a fan city and out again
          still.t += dt; alpha *= Math.min(1, still.t / .8, (7 - still.t) / .8);
          pos = P(still.p[0], still.p[1]);
          if (still.t > 7) { end(); return; }
        } else if (pause > 0) {   // between crossings: gone behind the globe, reappears elsewhere
          pause -= dt;
          if (pause <= 0) { const c = live.current.center(); if (c) route = makeRoute(c); f = 0; }
        } else {
          f += (SANTA.speed * R * dt) / route.total;
          if (f >= 1) { if (left-- > 0) pause = between([2, 4]); else if (!parts.length) { end(); return; } }
          if (f < 1) {
            const here = along(route, f), ahead = along(route, Math.min(1, f + .01));
            pos = P(here[0], here[1]);
            const p2 = P(ahead[0], ahead[1]);
            if (pos && p2) {   // face the direction of travel; mirror instead of flying upside down
              const a = Math.atan2(p2[1] - pos[1], p2[0] - pos[0]), right = Math.cos(a) >= 0;
              const want = Math.max(-.6, Math.min(.6, right ? a : a - Math.PI * Math.sign(a)));
              if ((right ? 1 : -1) !== flip) { flip = right ? 1 : -1; rot = want; }
              rot += (want - rot) * Math.min(1, dt * 6);
            }
            alpha *= Math.min(1, f * 12, (1 - f) * 12);
            if (pos) {   // sparkles leave from behind the sleigh and stay over the place they were dropped
              emit += dt * 34;
              while (emit >= 1 && parts.length < 110) {
                emit--;
                const ox = -88 * scale * flip, oy = 14 * scale, cs = Math.cos(rot), sn = Math.sin(rot);
                parts.push({ lon: here[0], lat: here[1], dx: ox * cs - oy * sn + (Math.random() - .5) * 6, dy: ox * sn + oy * cs + (Math.random() - .5) * 6,
                  vx: (Math.random() - .5) * 10, vy: 4 + Math.random() * 12, age: 0, life: 1.2 + Math.random() * 1.1,
                  size: 5 + Math.random() * 7, white: Math.random() < .45, ph: Math.random() * 6 });
              }
            }
          }
        }

        // trail
        for (let i = parts.length - 1; i >= 0; i--) {
          const s = parts[i]; s.age += dt;
          if (s.age >= s.life) { parts.splice(i, 1); continue; }
          const q = P(s.lon, s.lat); if (!q) continue;
          const k = 1 - s.age / s.life, tw = .6 + .4 * Math.sin(s.age * 18 + s.ph);
          g.globalAlpha = k * tw * SANTA.opacity;
          const z = s.size * (.6 + .4 * k);
          g.drawImage(s.white ? sparks.w : sparks.b, q[0] + s.dx + s.vx * s.age - z / 2, q[1] + s.dy + s.vy * s.age - z / 2, z, z);
        }

        // sleigh + its tap target
        const btn = hit.current;
        if (pos && alpha > .02) {
          g.globalAlpha = alpha;
          g.save(); g.translate(pos[0], pos[1]); g.rotate(rot); g.scale(scale * flip, scale);
          g.drawImage(img(Math.floor(now / 160) % 2 as 0 | 1, outline), -SW / 2, -SH / 2, SW, SH);
          g.restore();
          at.current = pos;
          if (btn) { btn.style.display = 'block'; btn.style.transform = `translate(${pos[0] - 48}px, ${pos[1] - 26}px)`; }
        } else if (btn) { btn.style.display = 'none'; at.current = null; }
        g.globalAlpha = 1;
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };

    schedule();
    return () => { stopped = true; clearTimeout(timer); cancelAnimationFrame(raf); };
  }, [on]);

  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 5000); return () => clearTimeout(t); }, [msg]);

  if (!on) return null;
  const tap = () => { const p = at.current || [innerWidth / 2, innerHeight / 2]; setMsg({ x: p[0], y: p[1] }); track('santa_tap'); };
  return (
    <>
      <canvas ref={cv} className="santa" aria-hidden="true" />
      <button ref={hit} type="button" className="santa-hit" aria-label="Santa's sleigh: tap for a Christmas message" onClick={tap} tabIndex={-1} />
      {msg ? (
        <div className="santa-msg" role="status" style={{ left: Math.max(12, Math.min(innerWidth - 252, msg.x - 120)), top: Math.max(12, msg.y - 96) }}>
          <b>Have a very Backstreet Christmas!</b>
          <span>Larger than life. Brighter together.</span>
        </div>
      ) : null}
    </>
  );
}
