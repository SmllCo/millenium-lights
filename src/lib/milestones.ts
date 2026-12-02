// Milestone celebrations: which one to show, and whether this browser has already seen it.
// The milestones themselves are recorded by the database (see supabase.sql); this file only reads them.
import { store, mine, MilestoneRec } from './store';
import { fmt } from './util';

export type MyMilestone = { threshold: number; id: string };

export const milestoneLink = (t: number) => 'https://bsbarmy.com/milestone/' + t;
export const ordinal = (n: number) => {
  const r100 = n % 100, r10 = n % 10;
  const suf = r100 >= 11 && r100 <= 13 ? 'th' : r10 === 1 ? 'st' : r10 === 2 ? 'nd' : r10 === 3 ? 'rd' : 'th';
  return fmt(n) + suf;
};
export const headline = (t: number) => `${fmt(t)} lights. Look how bright we’re shining!`;

// --- "seen" flags: localStorage, else sessionStorage, else memory (this visit only) ---
const mem = new Set<string>();
const key = (t: number, who: 'seen' | 'contributor-seen') => `millennium-lights:milestone:${t}:${who}`;
function get(k: string) {
  try { if (localStorage.getItem(k)) return true; } catch { /* unavailable */ }
  try { if (sessionStorage.getItem(k)) return true; } catch { /* unavailable */ }
  return mem.has(k);
}
function set(k: string) {
  mem.add(k);
  try { localStorage.setItem(k, '1'); return; } catch { /* unavailable */ }
  try { sessionStorage.setItem(k, '1'); } catch { /* unavailable */ }
}
export const seen = { general: (t: number) => get(key(t, 'seen')), contributor: (t: number) => get(key(t, 'contributor-seen')) };
export function markSeen(t: number, contributor = false) {
  set(key(t, 'seen'));                       // the contributor's card counts as seeing the general one too
  if (contributor) set(key(t, 'contributor-seen'));
  // Seeing a celebration also retires any smaller one still in its 48 h window
  // (e.g. 1,000 and 5,000 both active): a newcomer sees only the biggest, once.
  for (const m of achieved()) if (m.threshold < t) set(key(m.threshold, 'seen'));
}

// --- what's achieved, and what this device's own lightsticks reached ---
let cache: { now: number; list: MilestoneRec[]; fetched: number } | null = null;
let myCache: MyMilestone[] = [];
export const achieved = () => cache?.list || [];
export const myMilestones = () => myCache;
export const milestoneFor = (lightId: string) => myCache.find((m) => m.id === lightId) || null;

export async function refreshMilestones() {
  const r = await store.milestones();
  cache = { ...r, fetched: Date.now() };
  try { myCache = await store.myMilestones(mine.all()); } catch { /* keep the last known */ }
  return cache;
}
/** Server time now (the server clock decides the 48-hour window, not the visitor's clock). */
const serverNow = () => (cache ? cache.now + (Date.now() - cache.fetched) : Date.now());

export type Due = { threshold: number; mine?: string; link?: boolean } | null;
/**
 * The celebration this browser should see automatically, if any:
 * 1) a milestone lit by this device's own lightstick that it hasn't celebrated yet (any time — it was theirs);
 * 2) otherwise the highest active (within 48 h) milestone it hasn't seen.
 */
export function dueCelebration(): Due {
  const mineDue = myCache.filter((m) => !seen.contributor(m.threshold)).sort((a, b) => b.threshold - a.threshold)[0];
  if (mineDue) return { threshold: mineDue.threshold, mine: mineDue.id };
  const now = serverNow();
  const active = achieved().filter((m) => m.at <= now && now < m.until && !seen.general(m.threshold)).sort((a, b) => b.threshold - a.threshold)[0];
  return active ? { threshold: active.threshold } : null;
}
export const milestoneFromUrl = () => { const m = location.pathname.match(/^\/milestone\/(\d{1,9})\/?$/); return m ? +m[1] : null; };
