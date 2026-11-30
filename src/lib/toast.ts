type Fn = (t: string) => void;
const subs = new Set<Fn>();
export function toast(text: string) { subs.forEach((f) => f(text)); }
export function onToast(f: Fn) { subs.add(f); return () => { subs.delete(f); }; }
export async function copyText(t: string) {
  try { await navigator.clipboard.writeText(t); toast('Link copied'); } catch { toast('Copy the link from the box above'); }
}
