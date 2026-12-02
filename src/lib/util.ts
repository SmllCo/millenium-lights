export const isBrowser = typeof window !== 'undefined';
export const LS = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
export const reducedMotion = () => isBrowser && !!window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const fmt = (n: number) => n.toLocaleString('en-US');
export const rid = (n: number) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join(''); };
export function hash(s: string) { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed: number) { return () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export async function sha(s: string) {
  try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join(''); }
  catch { return 'x' + hash(s); }
}
export const dateStr = (t: number) => { try { return new Date(t).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; } };
export function loadScript(src: string) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
export const isMobileWidth = () => isBrowser && innerWidth < 760;

/**
 * Where a light is drawn. Until Dec 2026 coordinates were stored rounded to 0.001° (about 110 m), so in busy
 * cities (Mexico City, Lima…) those lights lined up on a visible grid and some sat exactly on top of each other.
 * Those older lights are drawn at their own fixed spot inside their 0.001° square, picked from their id:
 * display only, the same on every device and visit, never more than ~55 m from the stored position.
 * Newer lights are stored with 4 decimals (~11 m) and are drawn exactly where they are.
 */
const onOldGrid = (v: number) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6;
export function shownAt(L: { id: string; lon: number; lat: number }): [number, number] {
  if (!onOldGrid(L.lon) || !onOldGrid(L.lat)) return [L.lon, L.lat];
  const r = rng(hash(L.id + 's'));
  return [L.lon + (r() - .5) * .001, L.lat + (r() - .5) * .001];
}
