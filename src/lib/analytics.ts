// Privacy-friendly visit stats with Umami (no cookies, no personal data).
// Turned on only when VITE_UMAMI_WEBSITE_ID is set (Vercel → Settings → Environment Variables).
// Nothing personal is ever sent: no names, messages, cities or lightstick IDs.
import { CONFIG } from '../config';

declare global { interface Window { umami?: { track: (...a: any[]) => void } } }

const queue: [string, Record<string, string | number> | undefined][] = [];
let started = false;

/** Adds the Umami script once, only on the live site. */
export function startAnalytics() {
  if (started || typeof document === 'undefined' || !CONFIG.UMAMI_WEBSITE_ID) return;
  started = true;
  const s = document.createElement('script');
  s.defer = true;
  s.src = CONFIG.UMAMI_SRC;
  s.dataset.websiteId = CONFIG.UMAMI_WEBSITE_ID;
  s.dataset.domains = 'bsbarmy.com';          // previews and localhost are never counted
  s.dataset.beforeSend = 'mlBeforeSend';      // groups /light/<id> into one page
  (window as any).mlBeforeSend = (_type: string, payload: any) => {
    if (payload && typeof payload.url === 'string') payload.url = payload.url.replace(/^\/light\/[^/?#]+/i, '/light');
    return payload;
  };
  s.onload = () => { while (queue.length) { const [n, d] = queue.shift()!; try { window.umami?.track(n, d); } catch { /* ignore */ } } };
  document.head.appendChild(s);
}

/** Records an event such as "lightstick-lit". Safe to call before the script loads, or with analytics off. */
export function track(name: string, data?: Record<string, string | number>) {
  if (!CONFIG.UMAMI_WEBSITE_ID || typeof window === 'undefined') return;
  try { if (window.umami) window.umami.track(name, data); else if (queue.length < 30) queue.push([name, data]); } catch { /* ignore */ }
}
