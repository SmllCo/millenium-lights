import { ABOUT_TITLE, HOME_TITLE } from '../config';
import type { Panel } from '../AppContext';
import { cname } from './countries';

/** Keeps the address bar and tab title in step with what is on screen: /, /about, /light/<id>. */
export function syncRoute(open: boolean, panel: Panel | null) {
  let path = '/', title = HOME_TITLE, push = false;
  if (open && panel) {
    if (panel.kind === 'about') { path = '/about'; title = ABOUT_TITLE; push = !!panel.push; }
    else if (panel.kind === 'light') { path = '/light/' + panel.light.id; title = 'A lightstick from ' + cname(panel.light.country) + ' | Millennium Lights'; }
    else if (panel.kind === 'unavailable' || panel.kind === 'awaiting') path = '/light/' + panel.id;
    // only a shared /milestone/<n> link shows that address; the automatic celebration stays on / (so it isn't counted as an extra page view)
    else if ((panel.kind === 'milestone' || panel.kind === 'mshare') && panel.link) { path = '/milestone/' + panel.t; title = `Millennium Lights | ${panel.t.toLocaleString('en-US')} Lights and Counting`; }
  }
  document.title = title;
  if (location.pathname + location.hash === path) return;
  try { history[push && location.pathname !== path ? 'pushState' : 'replaceState'](null, '', path + location.search); } catch { /* ignore */ }
}
export function lightIdFromUrl() {
  const m = location.pathname.match(/^\/light\/([a-z0-9]{6,16})\/?$/i) || location.hash.match(/^#light-([a-z0-9]{6,16})$/i);
  return m ? m[1].toLowerCase() : null;
}
