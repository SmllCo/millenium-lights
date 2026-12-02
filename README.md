# Millennium Lights

Interactive world map where Backstreet Boys fans light a Millennium-blue or white lightstick. Built with **Vite + React + TypeScript**, Mapbox GL JS, Supabase and Vercel.

## Run it locally

```
npm install
cp .env.example .env.local     # then fill in your keys
npm run dev                    # http://localhost:5173
```
Without Supabase keys the app runs in preview mode, saving lights only in your browser. Without a Mapbox token the map area shows a note.

`npm run build` builds into `dist/` and then prerenders `index.html` and `about.html`, so search engines get real HTML.

## Project structure

| Path | What it is |
|---|---|
| `index.html` | Page template: titles, descriptions, social preview tags, structured data, icons |
| `src/App.tsx` | Screen layout, shared state, and the URLs `/`, `/about` and `/light/<id>` |
| `src/components/` | `WorldMap` (Mapbox globe), `Ceremony` (lighting animation), `LightStick`, `Sheet` (panels), `LightingMenu`, `Toast` |
| `src/panels/` | Panels: lighting form, lightstick details, Explore, Find, Stats, Share, Contact, About, Go to your area, confirmations |
| `src/lib/` | Data (`store.ts`), lighting palettes, countries, share image, placement on the map |
| `src/config.ts` | Settings read from environment variables |
| `src/styles.css` | All styling (Millennium palette) |
| `scripts/prerender.tsx` | Runs after the build; writes real HTML into `dist/index.html` and `dist/about.html` |
| `api/light.js`, `api/og.js` | Vercel functions: share previews and images for each lightstick link |
| `public/` | Icons, share image, `robots.txt`, `sitemap.xml`, `404.html`, `site.webmanifest` |
| `supabase/` | Database (`supabase.sql`) and the contact e-mail function |

## Setup

### 1. Mapbox (the map)
1. Create a public token at mapbox.com → **Tokens**.
2. Under **URL restrictions**, add `https://bsbarmy.com` and `https://www.bsbarmy.com`, plus `http://localhost:5173` for local work.

The first 50,000 map loads a month are free; one visit is one map load. Set a usage alert.

### 2. Supabase (shared lights)
1. Create a project.
2. **SQL Editor** → paste all of `supabase/supabase.sql` → **Run**. Change `CHANGE-ME-millennium-lights-salt` first. The script is safe to re-run.
3. Copy the Project URL and the anon key from **Project Settings → API**.

### 3. Server functions (lighting + contact e-mail)
There are two small Supabase Edge Functions:
- **`light`:** lights a lightstick and enforces one lightstick per person. Browsers can't write to the database directly.
- **`contact`:** sends the contact form by e-mail.

Both use the same secrets.
Messages are sent by a Supabase Edge Function through Resend. The recipient address exists only as a server secret: it is never in the site's code or in any browser request.
1. Create a resend.com account, verify `bsbarmy.com` and create an API key.
2. With the Supabase CLI, from this folder:
   ```
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase secrets set CONTACT_TO="<the inbox that should receive messages>"
   supabase secrets set CONTACT_FROM="Millennium Lights <contact@bsbarmy.com>"
   supabase secrets set RESEND_API_KEY="re_..."
   supabase secrets set ALLOWED_ORIGINS="https://bsbarmy.com,https://www.bsbarmy.com"
   supabase secrets set CONTACT_SALT="any long random text"
   supabase functions deploy light --no-verify-jwt
   supabase functions deploy contact --no-verify-jwt
   ```
   You can also do this in the Supabase dashboard: under **Edge Functions**, create functions named exactly `light` and `contact` and paste the code from `supabase/functions/…/index.ts`, then add the secrets under **Edge Functions → Secrets**.

**Turn off JWT verification on both functions.** In the dashboard: Edge Functions → *function* → Settings → disable "Enforce JWT verification" (the CLI flag above does the same).

Browsers ask the function for permission before sending (a CORS "preflight"), and that request carries no key. With JWT verification on, Supabase rejects it and the browser shows *"Response to preflight request doesn't pass access control check"*.

This is safe: both functions only accept your own domains (`ALLOWED_ORIGINS`) and do their own checks.

**The site can't light lightsticks until the `light` function is deployed**, because the database only accepts lightsticks through it.
Optional bot check: put a Cloudflare Turnstile site key in `VITE_TURNSTILE_SITE_KEY`, then run `supabase secrets set TURNSTILE_SECRET="..."`.

### 4. Vercel
1. Push this folder to a GitHub repository and import it in Vercel. Framework, build command and output directory are already set in `vercel.json`.
2. **Settings → Environment Variables** (Production and Preview):
   - `VITE_MAPBOX_TOKEN`
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`: the same two values again, used by the share functions
   - `VITE_TURNSTILE_SITE_KEY`, optional
   - `VITE_UMAMI_WEBSITE_ID`, optional (visit stats, see below)
3. **Settings → Domains:** add `bsbarmy.com` and `www.bsbarmy.com`, and redirect www to `bsbarmy.com`. DNS, Search Console and Bing steps are in `SEO-GUIDE.md`.

## Map engine: Mapbox or MapLibre
The map can run on either engine; everything else (lights, clusters, colors, lighting modes, celebrations) is the same.

**Clusters** are computed by the site itself (`src/lib/cluster.ts`), not by the map engine. On MapLibre's globe the
zoom changes when the map is dragged north or south, which made the built-in clusters regroup during a simple drag.
Our clustering picks its level from a latitude-corrected zoom with a small margin, so clusters only change when you
really zoom. Sizes and the cluster radius are in `LOOK` at the top of `src/components/WorldMap.tsx`.

| `VITE_MAP_PROVIDER` | Engine | Map data | Cost |
|---|---|---|---|
| `mapbox` (default) | Mapbox GL JS | Mapbox dark style (needs `VITE_MAPBOX_TOKEN`) | 50,000 free map loads a month, then billed per load |
| `maplibre` | MapLibre GL JS (open source) | OpenFreeMap vector tiles (OpenStreetMap data) | Free, no key, no usage limits |

Optional: `VITE_MAP_STYLE_URL` changes the MapLibre base style (default `https://tiles.openfreemap.org/styles/dark`; we recolor it anyway).

**Trying MapLibre safely:** push this to a separate branch, set `VITE_MAP_PROVIDER=maplibre` for **Preview** only in Vercel → Settings → Environment Variables, and open the preview link Vercel gives you (preview sites are not indexed). Compare all five lighting modes and several zoom levels on a phone. To switch the live site, set the same variable for **Production** and redeploy; to go back, set it to `mapbox`.

## Milestone celebrations
At 1,000 · 5,000 · 10,000 · 25,000 · 50,000 · 100,000 · 250,000 · 500,000 · 1,000,000 published lightsticks the site celebrates with the whole BSB Army.

- **Recorded by the database**, in the same transaction that publishes the lightstick (a trigger on `lights`), so it works for every way of publishing: the light function, approving in the Table Editor, or SQL. Only `published` lightsticks count. Each threshold is recorded once (`unique`), even if the count later drops and rises again.
- **Thresholds** live in the `milestone_thresholds` table. To add one: `insert into public.milestone_thresholds values (2000000);`
- **48 hours**: each milestone is celebrated automatically for 48 hours from the moment the database recorded it (server clock). Each browser sees it once (`millennium-lights:milestone:<n>:seen` in local storage).
- **The fan whose lightstick reached it** gets their own card ("You lit our 1,000th light!") the first time they're on the site, found through the private key saved on their device. Nobody else can see who it was.
- **Share links**: `https://bsbarmy.com/milestone/1000` always opens that milestone (also after the 48 hours), with its own link preview. These pages are not indexed.
- Installing `supabase.sql` after a threshold has already been passed records it with the lightstick that really reached it and its real publication time.

**Preview without touching real data:** run the site locally without Supabase variables (preview mode). Lower the thresholds in the browser console with `localStorage.ml_local_thresholds='[3,5]'`, light a few test lightsticks, reload.

## Visit stats (Umami)
Privacy-friendly analytics with Umami Cloud: no cookies, no cookie banner, and no names, messages, cities or lightstick IDs are ever sent.

1. Create a free account at cloud.umami.is → **Add website** → domain `bsbarmy.com`.
2. Copy its **Website ID** into Vercel as `VITE_UMAMI_WEBSITE_ID` (Production) and redeploy.
3. Only visits on `bsbarmy.com` are counted (not previews or localhost). All `/light/<id>` pages are grouped as `/light`.

Events (Umami → Events):

| Event | When | Data |
|---|---|---|
| `lightstick-lit` | a lightstick is lit | color, country code |
| `lightstick-blocked` | the one-per-fan or spam rules stopped one | reason |
| `form-opened` | "Light your lightstick" opened | |
| `explore-opened`, `find-opened`, `stats-opened` | those sheets opened | |
| `light-viewed`, `group-viewed` | a lightstick or a cluster opened | |
| `share-opened`, `shared` | share sheet opened / shared or link copied | what, how |
| `contact-sent` | contact message accepted | |

**Track each group separately** by sharing tagged links, e.g.
`https://bsbarmy.com/?utm_source=fb-europe`, `?utm_source=fb-canada`, `?utm_source=whatsapp`.
Umami shows them under **UTM**. Lightstick share links keep working as before.

## One lightstick per fan
Every field in the form is required. To stop one person from lighting many lightsticks, without accounts or e-mail, these layers work together:
1. **This browser:** if it already lit a lightstick that is on the map or awaiting approval, the form shows "You've already lit your lightstick" instead.
2. **Per device:** each browser gets an anonymous random ID, kept in localStorage and a cookie. The server allows one lightstick per ID.
3. **Per connection:** at most 3 lightsticks per day from the same internet connection, which leaves room for a family sharing Wi-Fi.
4. **No copies:** the same message can't be published twice within 30 days.
5. **Bots:** an invisible Cloudflare Turnstile check, active once `VITE_TURNSTILE_SITE_KEY` (Vercel) and `TURNSTILE_SECRET` (Supabase) are set.

IPs and device IDs are only stored as salted hashes. The limits are in `light_stick` in `supabase/supabase.sql`.

Someone determined, using several devices with a VPN or private windows, can still add a few more. For that, rely on moderation and reports. Approved by the owner: no e-mail step.

If a fan removes their own lightstick in "Find my lightstick", their device can light a new one.

## City placement
When a fan types their city, the form suggests matching places in the chosen country using Photon (photon.komoot.io), a free search service over OpenStreetMap data. No account or key is needed.
- The light is placed at that city's position, spread up to about 2 km so lights don't stack exactly on top of each other.
- If the city can't be found, or no city is given, the light goes to an approximate point inside the country.
- Photon is a free public service with fair-use limits. If the site grows a lot, a self-hosted Photon or a paid geocoder can replace it in `src/lib/geocode.ts`.

## Moderation
- Messages with links, e-mail addresses, phone numbers or flagged words wait for approval. Everything else appears at once.
- To approve: Supabase → **Table Editor → lights** → filter `status = pending` → set `status` to `published` (or `hidden`).
- Five reports send a light back to `pending`.

## Christmas Easter egg (Santa's sleigh)

From December 1 to 25 (the visitor's own date) a small silver sleigh with three reindeer crosses the globe now and
then, leaving a fading blue and white sparkle trail; tapping it shows "Have a very Backstreet Christmas!". More often
on December 24–25, gone by itself on December 26. It's a separate drawing layer (`src/components/Santa.tsx`): nothing is
stored or counted, and lights, counters, milestones and map taps are untouched. It pauses with the tab, only appears
while the map shows a big part of the world, and with reduced motion it fades in still, without flying.

- Settings (dates, rhythm, speed, size, opacity): `SANTA` in `src/config.ts`.
- Switch it off at once: set `VITE_SANTA=off` in Vercel and redeploy (or `enabled: false` in `SANTA`).
- See it any day: open `/?santa=now` (appears after ~2 s at the Christmas Eve rhythm).
