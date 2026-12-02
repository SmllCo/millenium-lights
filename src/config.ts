// Public settings. Set them as environment variables in Vercel (or a local .env file):
//   VITE_SANTA (off = no Christmas sleigh), VITE_MAP_PROVIDER (mapbox | maplibre), VITE_MAPBOX_TOKEN (Mapbox only), VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_TURNSTILE_SITE_KEY (optional), VITE_UMAMI_WEBSITE_ID (optional)
const env: Record<string, string | undefined> = ((import.meta as any).env || {}) as any;

export const CONFIG = {
  MAPBOX_TOKEN: env.VITE_MAPBOX_TOKEN || '',            // public token (pk.…), restricted to your domains in Mapbox
  SUPABASE_URL: env.VITE_SUPABASE_URL || '',            // empty = this-device preview mode
  SUPABASE_ANON_KEY: env.VITE_SUPABASE_ANON_KEY || '',
  TURNSTILE_SITE_KEY: env.VITE_TURNSTILE_SITE_KEY || '', // optional, pairs with TURNSTILE_SECRET on the server
  UMAMI_WEBSITE_ID: env.VITE_UMAMI_WEBSITE_ID || '',     // optional visit stats (Umami Cloud); empty = off
  UMAMI_SRC: env.VITE_UMAMI_SRC || 'https://cloud.umami.is/script.js',
  // Map engine: 'mapbox' (default) or 'maplibre' (free OpenFreeMap tiles, no token needed)
  MAP_PROVIDER: (env.VITE_MAP_PROVIDER || 'mapbox').toLowerCase(),
  MAP_STYLE_URL: env.VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/dark',
  SITE: 'https://bsbarmy.com/',                          // canonical address used in share links
};
// Official Millennium Lights social accounts (shown in About and after lighting; also listed for search engines).
export const SOCIAL = [
  { name: 'Facebook', url: 'https://www.facebook.com/bsbmillenniumlights' },
  { name: 'Instagram', url: 'https://www.instagram.com/millenniumlights' },
  { name: 'TikTok', url: 'https://www.tiktok.com/@millenniumlights' },
] as const;
export const AUTO_APPROVE = true;   // preview mode only; with Supabase the server decides
export const GOAL = 1_000_000;
export const BLUE = '#62BCFF', WHITE = '#F5FAFF';
export const HOME_TITLE = 'Millennium Lights | Backstreet Boys & BSB Army';
export const ABOUT_TITLE = 'About Millennium Lights | A Backstreet Boys Fan Project';

/**
 * Christmas Easter egg: a small silver sleigh crossing the globe now and then (src/components/Santa.tsx).
 * A separate drawing layer only: never stored, never counted, never touches the lights or their clicks.
 * Kill switch: set VITE_SANTA=off in Vercel and redeploy (or set enabled: false here).
 * Test any day of the year: open bsbarmy.com/?santa=now (appears after ~2 s, at the Christmas Eve rhythm).
 */
export const SANTA = {
  enabled: env.VITE_SANTA !== 'off',
  month: 12, firstDay: 1, lastDay: 25,      // the visitor's own date: Dec 1-25, gone automatically from Dec 26
  peakDays: [24, 25],
  normal: { firstAfter: [25, 70], every: [180, 360], crossings: [1, 2] },   // seconds; crossings per appearance
  peak:   { firstAfter: [6, 15],  every: [50, 110],  crossings: [2, 3] },
  speed: 9,          // degrees of the globe per second (a crossing takes ~20 s)
  size: 1,           // 1 = about 84 px wide on computers, 64 px on phones
  opacity: .92,
  maxZoom: 5,        // only appears while the map shows a big part of the world
};
