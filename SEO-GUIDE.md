# Millennium Lights — SEO, deployment and search setup

## 1. What was implemented

**Indexable pages (complete in the initial HTML, no JavaScript needed to read them)**
- `/` — title *Millennium Lights | Backstreet Boys & BSB Army*, the requested meta description, canonical `https://bsbarmy.com/`, `lang="en"`, Open Graph + X card, JSON-LD (WebSite, WebPage, WebApplication).
- `/about` — the same world map with the About panel open. Own title, description and canonical, plus AboutPage JSON-LD with a breadcrumb.
- The About text (your new copy, with all five members' names, the Sphere, Homecoming, Into the Millennium and Europe 2027) is real HTML in both pages. It is the same content visitors see when they press the info button, not hidden keyword text.

**Shareable, non-indexed lightstick pages**
- Every published lightstick has a permanent link: `https://bsbarmy.com/light/<id>` (old `#light-` links still work).
- `api/light.js` returns the normal page with that fan's message, name and country in the title, description and preview tags, and the image `https://bsbarmy.com/og/light/<id>`. All of this is readable by Facebook, WhatsApp, X, Telegram and Discord without JavaScript.
- These pages are `noindex` (tag + `X-Robots-Tag` header) and are not in the sitemap. Sharing and indexing are separate.
- Status codes: published 200; pending or unknown 404 (pending never revealed); moderated-out 410; backend outage 503 with `Retry-After`.
- User text is HTML-escaped. Only public fields are used: no tokens, IP hashes or unpublished messages.
- `api/og.js` draws a 1200 × 630 image per lightstick: branding, the lit stick in the fan's color, the approved message, name and country, the tagline and BSBarmy.com. Any problem falls back to the standard image.

**Semantics and accessibility**
- One H1 (*Millennium Lights*, shown in capitals by CSS), H2 in panels.
- `<main>` and `<nav>` landmarks. The info button is now a real crawlable link to `/about`.
- The map region has a label and description pointing to the list views. Explore has a new **Latest lightsticks** list, an accessible alternative to tapping points on the map.
- The closed panel is now `inert`, so keyboard and screen-reader users don't land inside an invisible dialog.
- On-map text has a soft navy shadow so it stays readable in Day mode.

**Technical**
- `robots.txt` (everything open except `/api/`).
- `sitemap.xml` (`/` and `/about` only).
- `404.html`.
- `vercel.json`:
  - www → `https://bsbarmy.com` 301 redirect, clean URLs, no trailing slashes;
  - noindex on every host except `bsbarmy.com`, which covers preview and staging deployments;
  - security headers and caching.
- **Performance:** Mapbox GL JS and Supabase are separate code chunks loaded after the page appears, so the title, tagline and buttons paint before the map.
- **Icons:** favicon.svg / .ico / 96 px PNG, Apple touch icon, Android 192/512 and maskable icons, `site.webmanifest`, theme color.
- **Share image:** `og-image.jpg` at 1200 × 630, 74 KB. It shows a midnight globe with blue and white lights, BACKSTREET BOYS · MILLENNIUM LIGHTS, the tagline and BSBarmy.com. It uses no band photos or artwork.

## 2. Files

This is a Vite + React + TypeScript project. See `README.md` for the full structure.

- **`index.html`:** the page template with all homepage metadata, social tags, structured data and icons.
- **`scripts/prerender.tsx`:** runs after `vite build`. It renders the app to real HTML in `dist/index.html`, and in `dist/about.html` with the About metadata, so crawlers never see an empty app shell.
- **`scripts/seo.ts`:** the `/about` title, description and structured data.
- **`api/light.js`, `api/og.js`:** Vercel functions for `/light/<id>` share previews and their images. `api/light.js` reads `dist/index.html`.
- **`public/`:** `robots.txt`, `sitemap.xml`, `404.html`, the share image, icons and `site.webmanifest`.
- **`vercel.json`:** redirects, noindex for preview deployments, headers and caching.

## 3. Deploying on Vercel

Follow `README.md` → *Setup* (Mapbox, Supabase, contact e-mail, Vercel environment variables and domains). The build runs `npm run build`: the Vite build, then the prerender.

### DNS (at your domain provider)
Use exactly the records Vercel shows under Settings → Domains. Typically:
- `bsbarmy.com` → **A** record `76.76.21.21`
- `www` → **CNAME** `cname.vercel-dns.com`

Also keep:
- the Resend records for e-mail sending;
- the **TXT** record for Google Search Console (step 4.1).

### Check after deploying
- `https://bsbarmy.com/robots.txt` and `/sitemap.xml` open.
- `http://` and `www.` addresses redirect to `https://bsbarmy.com/`.
- View source on `/` and `/about`: titles, descriptions, the H1 and the About text are in the HTML.
- Open `https://bsbarmy.com/og/light/<id>` for a real lightstick to check its share image.
- Paste a lightstick link into the Facebook Sharing Debugger and opengraph.xyz.
- Paste `/` into Google's Rich Results Test and validator.schema.org.
- Run Lighthouse on mobile and desktop.

## 4. Google Search Console

1. **Verify:** search.google.com/search-console → Add property → **Domain** → `bsbarmy.com` → copy the TXT record → add it at your DNS provider → Verify. This covers http, https and www at once, with no tag in the page.
2. **Sitemap:** Indexing → Sitemaps → enter `sitemap.xml` → Submit.
3. **Request indexing:** URL Inspection → `https://bsbarmy.com/` → Request indexing. Repeat for `/about`.
4. **Inspect:** in URL Inspection → *Test live URL* → *View tested page*. Check the screenshot and HTML show the title, H1 and About text.
5. **Monitor errors:** Indexing → Pages. `/light/…` links listed as *Excluded by 'noindex' tag* is expected and correct. Watch for *Server error (5xx)*, *Not found (404)* on pages that should exist, and *Duplicate without user-selected canonical*.
6. **Impressions and clicks:** Performance → Search results → turn on Impressions, Clicks, CTR, Position. Open the **Queries** tab.
7. **Which fan searches bring visitors.** Use Performance → + Add filter → Query → *Custom (regex)*:
   - Band members: `(?i)nick|brian|littrell|aj |a\.j\.|mclean|howie|dorough|kevin|richardson`
   - Sphere / Las Vegas: `(?i)sphere|las vegas|vegas`
   - Homecoming / Into the Millennium: `(?i)homecoming|into the millennium|millennium tour`
   - Europe 2027 and tours: `(?i)europe|2027|tour|concert`
   - Fandom and brand: `(?i)bsb army|backstreet army|bsbarmy|millennium lights|ktbspa|backstreet pride`

   Compare date ranges (e.g. last 28 days vs. previous) and check the **Countries** tab to see where fans find you.

## 5. Bing Webmaster Tools

1. bing.com/webmasters → **Import from Google Search Console**, which brings in the verified site and sitemap. Or Add site → verify by DNS (CNAME) → Sitemaps → submit `https://bsbarmy.com/sitemap.xml`.
2. URL Inspection → `https://bsbarmy.com/` → Request indexing.
3. Search Performance → Queries for the same keyword groups as above.

## 6. Test results (what was actually run)

All tests ran in headless Chrome against the built files on a local server that mimics the Vercel routes. Mapbox and Supabase can't be reached from my environment, so a stand-in map and browser-only storage were used.

**Passed**
- Metadata: correct on `/`, `/about` and `404.html`. Title lengths are 46 and 55 characters; descriptions 148 and 141. One H1 per page, no duplicate IDs, no meta keywords tag.
- JSON-LD on both pages parses as valid JSON with the intended types. Not yet run through Google's Rich Results Test or validator.schema.org.
- `api/light.js` against mocked Supabase responses:
  - status codes are correct for published, pending, hidden, unknown, malformed and backend-down;
  - HTML in fan messages is escaped;
  - `noindex` header and tag are present, and there's no JSON-LD on light pages.
- Existing features with no errors:
  - `/about` from the info button, back button and direct visit;
  - lighting a stick, its share link and opening that link in a fresh tab;
  - unknown links;
  - Contact from About;
  - Explore with the latest list.
- Accessibility:
  - every control has an accessible name;
  - the keyboard tab order is logical, with visible focus rings;
  - the dialog takes focus and Escape closes it;
  - the closed panel is inert;
  - the lighting flow completes with reduced motion (confirmation after 1.4 s).
- Layout: no horizontal overflow and no page scrolling at 320, 390, 768 and 1440 px; no touch target smaller than 24 px.
- Contrast:
  - main text 17.3:1;
  - secondary text 8.0:1 at night;
  - button 12.2:1;
  - placeholder 4.7:1.
- Privacy: the contact recipient address appears in no file of the package.

**React version (December 2026):**
- Built here with esbuild, the bundler Vite uses internally; the real `vite build` was not run. The real prerender script ran and produced `index.html` and `about.html` with the H1, tagline and About text in the HTML.
- Tested in headless Chrome with a stand-in map and browser-only storage:
  - homepage, `/about` (button, back button, direct visit), Contact validation;
  - Day lighting mode, the form validation and the full lighting ceremony to confirmation;
  - Share (Standard and Story images), Find, Explore (latest list, by country, random), stats, Go to your area;
  - tapping a light on the map, a fresh `/light/<id>` link and an unknown link.
- No errors and no hydration warnings. The layout matches the previous version.

**Not run here**
- Lighthouse, real Core Web Vitals, and Facebook, X or WhatsApp previews: none can be measured without the live site. The local LCP of 60 ms is meaningless for production.
- `api/og.js`: it needs the `@vercel/og` package and internet access, so it was not executed at all. Check it after deploying by opening `https://bsbarmy.com/og/light/<id>` for a real lightstick.

## 7. Limitations and open points

- **Share image map:** the image shows a globe with grid lines, not continent outlines. No map data was available in my environment. I can redo it with real coastlines once the site is live, or from a screenshot you send.
- **Per-light images:**
  - they are cached for up to a day, so if a moderator hides a message, its preview image can linger on social platforms for up to 24 hours;
  - Chinese, Japanese and Korean characters may not render in them; the fallback is the standard image only if rendering fails completely.
- **Performance target:** Mapbox GL JS is a large library (about 1 MB). The page's text and buttons now appear before it loads, but a mobile Lighthouse score of 90+ may not be reachable while it is used. Measure after deploying.
- **Old Claude preview:** the page published inside Claude is the older version and does not include these changes.

## 8. Recommendations that need your approval

- **AI crawlers:** all crawlers are currently allowed. If you don't want the content used for AI training, you could add `User-agent: Google-Extended` / `GPTBot` / `CCBot` → `Disallow: /` to `robots.txt`. This does not affect normal Google or Bing search.
- **IndexNow:** for faster Bing updates. Optional.
- **Translations:** when you add a language, give it its own URL (e.g. `/es/`, `/es/about`), a translated About and metadata, `hreflang` tags between all versions plus `x-default` → `/`, and new sitemap entries. Nothing was added now, because hreflang must only point to pages that exist.
- **Future content:** pages such as fan concert memories for the Sphere, Homecoming or Europe 2027 should only be added when they have real, approved content. The homepage stays the map.
