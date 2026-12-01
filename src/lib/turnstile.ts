// Cloudflare Turnstile (invisible bot check). Active only when VITE_TURNSTILE_SITE_KEY is set.
import { CONFIG } from '../config';
import { loadScript } from './util';

let loaded: Promise<boolean> | null = null;
export const turnstileOn = () => !!CONFIG.TURNSTILE_SITE_KEY;
function load() {
  if (!turnstileOn()) return Promise.resolve(false);
  if (!loaded) loaded = loadScript('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit').then(() => true).catch(() => false);
  return loaded;
}
/** Renders the widget into `el`; returns a getter for the current token and a reset function. */
export async function mountTurnstile(el: HTMLElement | null) {
  const state = { token: '', id: null as any };
  const T = (await load()) ? (window as any).turnstile : null;
  if (T && el) {
    try {
      state.id = T.render(el, { sitekey: CONFIG.TURNSTILE_SITE_KEY, theme: 'dark', appearance: 'interaction-only',
        callback: (t: string) => { state.token = t; }, 'expired-callback': () => { state.token = ''; } });
    } catch { /* ignore */ }
  }
  return {
    token: () => state.token,
    reset: () => { try { if (T && state.id != null) { T.reset(state.id); state.token = ''; } } catch { /* ignore */ } },
  };
}
