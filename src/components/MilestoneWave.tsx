// The milestone celebration: a soft wave of light sweeps the world from west to east, every published
// lightstick it reaches brightens with expanding Millennium-blue and white halos, the whole world peaks
// together, then everything settles back. It is drawn on a transparent layer above the map using the real
// lightstick positions; the map, its lighting mode and the lights themselves are never changed.
import { useEffect, useRef } from 'react';
import type { LightPoint } from '../lib/store';

type Props = {
  run: number;                                     // change to start a new celebration (0 = idle)
  lights: LightPoint[];
  project(lon: number, lat: number): [number, number] | null;
  reduced: boolean;
  onDone(): void;
};

function sprite(color: string) {
  const s = document.createElement('canvas'); s.width = s.height = 96; const g = s.getContext('2d')!;
  const gr = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.1, color); gr.addColorStop(.35, color + '88'); gr.addColorStop(1, color + '00');
  g.fillStyle = gr; g.fillRect(0, 0, 96, 96); return s;
}
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export function MilestoneWave({ run, lights, project, reduced, onDone }: Props) {
  const cv = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone); done.current = onDone;
  const data = useRef({ lights, project }); data.current = { lights, project };

  useEffect(() => {
    if (!run) return;
    const c = cv.current!; const dpr = Math.min(2, devicePixelRatio || 1);
    const W = innerWidth, H = innerHeight; c.width = W * dpr; c.height = H * dpr; c.style.display = 'block';
    const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const spr = { blue: sprite('#62BCFF'), white: sprite('#E9F3FF') };
    // a stable sample keeps it smooth with very many lights
    const all = data.current.lights, step = Math.max(1, Math.ceil(all.length / 2500));
    const pts = all.filter((_, i) => i % step === 0);
    const T = reduced ? 1400 : 3600;
    let raf = 0; const t0 = performance.now();

    const frame = (now: number) => {
      const t = now - t0;
      g.clearRect(0, 0, W, H);
      g.globalCompositeOperation = 'lighter';
      // whole-world level: rises at the climax and settles at the end
      const climax = reduced ? Math.sin(Math.PI * Math.min(1, t / T)) : smooth((t - 1900) / 700) * (1 - smooth((t - 2750) / 850));
      // wave front position (screen x), west → east, over the first 2.6 s
      const front = reduced ? -1e9 : -0.15 * W + smooth(t / 2600) * 1.3 * W;
      const band = W * .16;

      if (!reduced && t < 2700) {   // the soft wave of illumination itself
        const gr = g.createLinearGradient(front - band * 1.6, 0, front + band * .6, 0);
        gr.addColorStop(0, 'rgba(98,188,255,0)'); gr.addColorStop(.7, 'rgba(98,188,255,.07)'); gr.addColorStop(.92, 'rgba(233,243,255,.10)'); gr.addColorStop(1, 'rgba(233,243,255,0)');
        g.fillStyle = gr; g.fillRect(front - band * 1.6, 0, band * 2.2, H);
      }
      if (climax > 0) {   // the arena moment: the whole world glows
        const gr = g.createRadialGradient(W / 2, H * .48, 0, W / 2, H * .48, Math.max(W, H) * .7);
        gr.addColorStop(0, `rgba(120,196,255,${.16 * climax})`); gr.addColorStop(1, 'rgba(98,188,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
      }
      const { project } = data.current;
      for (const L of pts) {
        const p = project(L.lon, L.lat); if (!p) continue;
        let k: number, ring = 0;
        if (reduced) k = climax;
        else {
          const d = (front - p[0]) / band;                  // > 0 once the wave has passed this light
          const hit = Math.exp(-((d - .2) * (d - .2)) / .18);   // brightest just as the wave arrives
          const after = d > 0 ? .35 * (1 - smooth((t - 2900) / 700)) : 0;
          k = Math.max(hit, after, climax);
          ring = d > 0 ? Math.min(1, d / 2.2) : 0;          // halo expands after the wave passes
        }
        if (k < .02) continue;
        const s = L.color === 'white' ? spr.white : spr.blue;
        const r = 9 + 22 * k;
        g.globalAlpha = Math.min(1, k); g.drawImage(s, p[0] - r, p[1] - r, r * 2, r * 2);
        if (!reduced && ring > 0 && ring < 1) {
          g.globalAlpha = (1 - ring) * .55 * Math.max(k, .4);
          g.strokeStyle = L.color === 'white' ? '#E9F3FF' : '#62BCFF'; g.lineWidth = 1.4;
          g.beginPath(); g.arc(p[0], p[1], 6 + ring * 30, 0, 7); g.stroke();
        }
      }
      g.globalAlpha = 1;
      if (t < T) raf = requestAnimationFrame(frame);
      else { g.clearRect(0, 0, W, H); c.style.display = 'none'; done.current(); }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); g.clearRect(0, 0, W, H); c.style.display = 'none'; };
  }, [run, reduced]);

  return <canvas ref={cv} className="mwave" aria-hidden="true" />;
}
