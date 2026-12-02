// Data: Supabase when configured (shared), otherwise this device only (preview).
import { AUTO_APPROVE, CONFIG } from '../config';
import { LS, sha } from './util';

export type Color = 'blue' | 'white';
export type LightPoint = { id: string; color: Color; lon: number; lat: number; country: string; at: number };
export type LightDetail = LightPoint & { name: string; city: string; since: number | null; msg: string; status: string };
export type StatusOnly = { id: string; status: string };
export type NewLight = Omit<LightDetail, 'status'>;
export type MilestoneRec = { threshold: number; at: number; until: number };

let sb: any = null;
export const DET = new Map<string, LightDetail>();   // details cache

const pick = (d: any): LightDetail => ({
  id: String(d.id), color: d.color === 'white' ? 'white' : 'blue', name: String(d.name || '').slice(0, 40), country: String(d.country || ''),
  city: String(d.city || '').slice(0, 60), since: Number.isInteger(d.since) ? d.since : null, msg: String(d.msg || '').slice(0, 500),
  status: d.status || 'published', at: typeof d.at === 'number' ? d.at : Date.parse(d.at) || 0, lon: +d.lon, lat: +d.lat,
});
const localAll = (): any[] => LS.get('ml_local', []);
// Preview mode only (no Supabase): milestones from this device's own test lights, in publication order.
// Thresholds can be lowered for testing with localStorage 'ml_local_thresholds' (e.g. [3,5]).
function localMilestones(): (MilestoneRec & { id?: string })[] {
  const pub = localAll().filter((d) => d.status === 'published').sort((a, b) => a.at - b.at);
  const ts: number[] = LS.get('ml_local_thresholds', [1000, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000]);
  return ts.filter((t) => pub.length >= t).map((t) => { const d = pub[t - 1]; return { threshold: t, at: d.at, until: d.at + 48 * 3600e3, id: d.id }; });
}

export function needsReview(t: string) {
  const s = t.toLowerCase();
  return /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|ru|xyz|ly|me|co)\b|@[a-z0-9-]+\.[a-z])/.test(s) || /\d[\d\s().-]{8,}\d/.test(s) ||
    /\b(fuck|shit|cunt|bitch|whore|slut|nigg|fag|retard|rape|kys|kill yourself|nazi)/.test(s);
}

const toPoints = (rows: any): LightPoint[] => (Array.isArray(rows) ? rows : []).map((r: any) => ({ id: r[0], color: r[1] === 'w' ? 'white' : 'blue', lon: +r[2], lat: +r[3], country: r[4], at: +r[5] }));
async function cached(path: string) {
  const r = await fetch(path, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('cache ' + r.status);
  return r.json();
}

export const store = {
  get local() { return !sb; },
  async init() {
    if (CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY) {
      try { const m = await import('@supabase/supabase-js'); sb = m.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: false } }); }
      catch { sb = null; }
    }
    return !sb;
  },
  // light a stick through the "light" Edge Function, which enforces one lightstick per person.
  // Returns 'published' | 'pending' | 'already_lit' | 'rate_limited' | 'duplicate' | 'similar' | 'bot_check'.
  async light(doc: NewLight, token: string, device: string, turnstile = ''): Promise<string> {
    if (sb) {
      const r = await fetch(CONFIG.SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/light', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: CONFIG.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + CONFIG.SUPABASE_ANON_KEY },
        body: JSON.stringify({ ...doc, token, device, turnstile }),
      });
      const out = await r.json().catch(() => ({}));
      if (r.ok && out.ok) return out.status;
      if (out.error === 'bot_check') return 'bot_check';
      throw new Error(out.error || 'light failed');
    }
    // preview mode: the same rules, on this device only
    const a = localAll();
    if (a.some((d) => d.device === device)) return 'already_lit';
    if (a.some((d) => String(d.msg).toLowerCase() === doc.msg.toLowerCase())) return 'duplicate';
    const status = AUTO_APPROVE && !needsReview(doc.msg + ' ' + doc.name + ' ' + doc.city) ? 'published' : 'pending';
    a.push({ ...doc, status, device, th: await sha(token) }); LS.set('ml_local', a);
    return status;
  },
  /** Every published light. Comes from the shared cache (/api/points); Supabase directly only if that fails. */
  async points(): Promise<LightPoint[]> {
    if (sb) {
      try { return toPoints(await cached('/api/points')); }
      catch { const { data, error } = await sb.rpc('light_points'); if (error) throw error; return toPoints(data); }
    }
    return localAll().filter((d) => d.status === 'published').map(pick);
  },
  /** Only the lights lit, approved or edited in the last 20 minutes (small; for the 90-second updates). */
  async recentPoints(): Promise<LightPoint[]> {
    if (sb) {
      try { return toPoints(await cached('/api/points?recent=1')); }
      catch { const { data, error } = await sb.rpc('light_points_recent', { p_minutes: 20 }); if (error) throw error; return toPoints(data); }
    }
    return localAll().filter((d) => d.status === 'published').map(pick);
  },
  // full details for published lights, status only for others
  async byIds(ids: string[]): Promise<(LightDetail | StatusOnly)[]> {
    if (!ids.length) return [];
    if (sb) { const { data, error } = await sb.rpc('lights_by_id', { p_ids: ids }); if (error) throw error; return (data || []).map((d: any) => (d.status === 'published' ? pick(d) : { id: d.id, status: d.status })); }
    const m = new Map(localAll().map((d) => [d.id, d]));
    return ids.filter((i) => m.has(i)).map((i) => { const d = m.get(i); return d.status === 'published' ? pick(d) : { id: d.id, status: d.status }; });
  },
  async recent(): Promise<LightDetail[]> {
    if (sb) { const { data, error } = await sb.rpc('recent_lights'); if (error) throw error; return (data || []).map(pick); }
    return localAll().filter((d) => d.status === 'published').slice(-20).reverse().map(pick);
  },
  async inCountry(c: string): Promise<LightDetail[]> {
    if (sb) { const { data, error } = await sb.rpc('lights_in_country', { p_country: c }); if (error) throw error; return (data || []).map(pick); }
    return localAll().filter((d) => d.status === 'published' && d.country === c).slice(-80).reverse().map(pick);
  },
  async remove(id: string, token: string): Promise<boolean> {
    if (sb) { const { data, error } = await sb.rpc('remove_light', { p_id: id, p_token: token }); if (error) throw error; return !!data; }
    const a = localAll(), d = a.find((x) => x.id === id); if (!d || d.th !== (await sha(token))) return false;
    LS.set('ml_local', a.filter((x) => x.id !== id)); return true;
  },
  // Achieved milestones (public) and the server's clock. Preview mode works them out on this device.
  async milestones(): Promise<{ now: number; list: MilestoneRec[] }> {
    if (sb) {
      const { data, error } = await sb.rpc('milestones_public'); if (error) throw error;
      return { now: +data.now || Date.now(), list: (data.list || []).map((m: any) => ({ threshold: +m.threshold, at: +m.at, until: +m.until })) };
    }
    return { now: Date.now(), list: localMilestones().map(({ threshold, at, until }) => ({ threshold, at, until })) };
  },
  // Milestones reached by this device's own lightsticks (needs their private keys; never public).
  async myMilestones(own: { id: string; token?: string }[]): Promise<{ threshold: number; id: string }[]> {
    const withKey = own.filter((m) => m.token).slice(-20);
    if (!withKey.length) return [];
    if (sb) {
      const { data, error } = await sb.rpc('my_milestones', { p_ids: withKey.map((m) => m.id), p_tokens: withKey.map((m) => m.token) });
      if (error) throw error;
      return (data || []).map((m: any) => ({ threshold: +m.threshold, id: String(m.id) }));
    }
    const ids = new Set(withKey.map((m) => m.id));
    return localMilestones().filter((m) => m.id && ids.has(m.id)).map((m) => ({ threshold: m.threshold, id: m.id! }));
  },
  // Edit name, city/position and message with the lightstick's private key. Returns 'published' | 'pending'
  // (sent back to moderation) | 'not_found' | 'hidden' | 'duplicate' | 'invalid' | 'too_many'.
  async edit(id: string, token: string, f: { name: string; city: string; msg: string; lon: number; lat: number }): Promise<string> {
    if (sb) {
      const { data, error } = await sb.rpc('edit_light', { p_id: id, p_token: token, p_name: f.name, p_city: f.city, p_msg: f.msg, p_lon: f.lon, p_lat: f.lat });
      if (error) throw error; return String(data);
    }
    const a = localAll(), d = a.find((x) => x.id === id);
    if (!d || d.th !== (await sha(token))) return 'not_found';
    if (a.some((x) => x.id !== id && String(x.msg).toLowerCase() === f.msg.toLowerCase())) return 'duplicate';
    const status = needsReview(f.msg + ' ' + f.name + ' ' + f.city) ? 'pending' : d.status;
    Object.assign(d, { name: f.name, city: f.city, msg: f.msg, lon: +f.lon.toFixed(4), lat: +f.lat.toFixed(4), status });
    LS.set('ml_local', a); return status;
  },
  async report(id: string) {
    if (sb) { const { error } = await sb.rpc('report_light', { p_id: id }); if (error) throw error; return; }
    const a = LS.get<any[]>('ml_reports', []); a.push({ id, at: Date.now() }); LS.set('ml_reports', a);
  },
};
export async function details(id: string): Promise<LightDetail | StatusOnly | null> {
  if (DET.has(id)) return DET.get(id)!;
  const [d] = await store.byIds([id]);
  if (d && d.status === 'published') DET.set(id, d as LightDetail);
  return d || null;
}
export const isDetail = (d: any): d is LightDetail => !!d && d.status === 'published' && 'msg' in d;
export type Mine = { id: string; token?: string; at: number };
export const mine = { all: () => LS.get<Mine[]>('ml_mine', []), set: (m: Mine[]) => LS.set('ml_mine', m) };
