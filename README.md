# Jataka Charts

A pure static web app that renders **South Indian style Vedic charts** — D1 (Rasi)
and D9 (Navamsa) — from name, birth date (ddmmyyyy), time (AM/PM), and birth place.

## Accuracy

- Planetary longitudes via [Astronomy Engine](https://github.com/cosinekitty/astronomy)
  + Lahiri ayanamsa (quadratic fit) + IAU-1980 nutation, verified against Swiss
  Ephemeris to ≤ ~10 arc-seconds (Lagna ≤ 0.5").
- Mean Rahu/Ketu (default) or true osculating node.
- Ayanamsa selectable: Lahiri / Raman / KP / tropical.
- Timezone resolved from coordinates (`tz-lookup`) with historical offsets via `Intl`
  (handles old IST variants and DST).

## Files

- `index.html`, `styles.css`, `app.js` — UI
- `astro-core.js` — all astro math (shared browser/Node)
- `vendor/` — astronomy-engine + tz-lookup (no CDN needed)
- `test/` — `truth.py` (Swiss Ephemeris ground truth) + `verify.js` (comparison)

## Run locally

```
python -m http.server 8765     # or any static server
```

## Host

Upload the folder (minus `node_modules`, `test` optional) to GitHub Pages,
Netlify, Cloudflare Pages, or any static host. No backend required.
The only external call is OpenStreetMap Nominatim for place geocoding.

## Verify math

```
pip install pyswisseph
python test/truth.py > test/truth.json
node test/verify.js
```
