# Places I’ve slept

A browser-local travel atlas made with React, TypeScript and Vite. The world edition opens over East Asia. Drag to move, pinch or scroll to zoom, or use the map controls. **Fit map** shows the full extent. The same canvas stays on screen as you move between maps. Search works across countries, territories, states, regions and cities.

## Record a stay

- Open a country to explore it. Tap a city dot or label to record a stay. Tap it again to remove its direct stays. **Undo** restores the exact count. Use the list to select a place without changing the number. Use **+** and **−** for repeat stays.
- On a country map with city dots, tap land away from a city to add one stay without choosing a city. There is also a counter for the area itself. Tap outside the area to go back.
- The US opens to 50 states and the District of Columbia. Tap a state to mark it directly. Select the state in the list, search or zoom closer to see a short selection of 15 major cities. Alaska and Hawaii have their own insets.
- China opens to 31 province-level regions. Opening a region only zooms. Tap one of 369 city areas to mark its outline. The standalone China edition is also available at `?atlas=cn`. Its province and city names are Chinese in every language.
- Hong Kong and Macau each have one counter. Taiwan has its own map with 12 city destinations. Five remote areas have only an area counter. The world edition includes 250 countries and territories, using ISO 3166-1 codes plus XK for Kosovo.
- A single unspecified stay transfers to the first named place under it. Additional unspecified stays count separately. Every ancestor reflects its direct stays plus the totals below it. The fixed legend uses 0, 1, 2–3, 4–7 and 8+ in both themes. The marked list and accessible names include exact counts.
- Tab to the map and use the arrows to move, Enter or Space to choose and Escape to go back. In the world edition, **+**, **−** and **0** zoom in, zoom out and fit. Reduced motion switches framing instantly. The interface offers English, 简体中文 and 繁體中文 and follows the system color scheme unless you choose a theme.

**Export PNG** draws a 2400-pixel-wide image locally, using the same counts, color scale, typography and source credits. Choose the current area or the full atlas. The export fits the chosen geography independent of the current zoom. It includes counts where they fit and omits pins and editor controls. Copy needs a secure context and browser permission. Download the PNG or press and hold the preview on iOS if copy is unavailable. Native sharing appears on supported devices.

## Privacy and storage

A new browser starts with no stays. `StayStore` saves after each edit under `places-ive-slept:v2:<atlas-id>` in localStorage. The world edition starts from existing China counts on the same origin when it has no saved record yet. It can read older boolean selections, preserves repeat stays and combines former Hong Kong and Macau districts. The first world edit saves independently and leaves the original China key untouched.

Local previews and the published site have different origins. Clearing site data removes the records. A storage failure leaves edits in memory and displays a warning. Invalid records are ignored and newer formats are left intact. No accounts, location requests, live tiles, analytics or visit data in URLs. The map, fonts and image renderer are local assets. The GitHub icon is beside the language selector. Buy me a coffee is inside How it works. These links open only on request and carry no stay data.

## Run and verify

Use Node 24 and npm. The compiled maps and licensed font subsets are already included.

```sh
npm ci
npm run dev
npm test
npm run build
npx playwright install chromium webkit
npm run test:browser
```

`npm run build` typechecks and writes a relative-URL site to `docs/`. Run `node tests/serve.mjs` to try that build at [the project subpath on loopback](http://127.0.0.1:43177/places-ive-slept/). GitHub Pages can serve `main` → `/docs`. The local browser tests start their own server and check both editions in fresh Chromium and phone-sized WebKit contexts. They exercise real clipboard operations and save temporary downloads under ignored `.work/`.

To check the published China edition, run `npm run test:browser -- https://mikotokuroko.github.io/places-ive-slept/`. Once a site serves both editions, append `?atlas=world` to the URL to enable both sets of HTTPS checks. Only static assets run on Pages. Development and preview servers use loopback. Vite is pinned to 8.4.3, with a test for installed and locked versions against the patched minimum for [CVE-2026-140097](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7).

## Add another atlas

1. Put the licensed assets in `public/data/`. Use `src/atlases/china.ts` as a small adapter example. Export `loadNext(base: string): Promise<AtlasDefinition>` from `src/atlases/next.ts`. Give it a unique ID, sources, credit line, projection, label policy, levels and a bounded root.
2. Supply a flat array of places. Every ID starts with the atlas ID and a colon. Each non-root node has a parent ID, localized names and a projected point. Use one plane per map with positive y down and bounds `[left, top, right, bottom]`. Optional SVG path geometry uses even-odd interiors. Set `labelPoint` and `radius` for an interior name. A point-only leaf uses a dot. See `src/atlases/world.ts` for uneven depths and a composite sheet with insets.
3. Import the loader and register its result in `src/main.tsx`. The same navigation, storage, renderer and exporter follow the tree.

```tsx
import { loadNext } from './atlases/next.ts'

const atlas = registry.register(await loadNext(import.meta.env.BASE_URL))
root.render(<App atlas={atlas}/>)
```

`tests/fixture.mjs` registers an extra depth and reuses local IDs in a separate namespace. `tests/render-fixture.mjs` uses the real canvas, controller and PNG pipeline. Neither fixture ships.

## Geography and credits

The world uses Web Mercator centered on Greenwich. The overview frames 84° N to 60° S and expands to show Antarctica if it has a stay. Mercator enlarges areas near the poles. Some country views focus on principal islands or the mainland. The US uses a composite Albers projection, with Alaska at 30% scale and the main Hawaiian islands at mainland scale. Standalone China uses Albers equal-area centered on 105° E with standard parallels at 25° N and 47° N. Names, coastlines and boundaries vary by source. The atlas groups areas for travel records. Some prefectures use the name of their administrative seat. Offshore detail is generalized.

- Natural Earth [Admin 0 Map Units, Countries and Scale Rank Minor Islands](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-details/), [Admin 1](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/) and Land 5.1.1 provide the base polygons. [Lakes](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-lakes/) and Rivers 5.0.0 provide the Great Lakes, Lake Saint Clair and river details. Shaded relief uses SR_LR 2.0.0. [Populated Places 5.1.2](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/) supplies additional names and translations. These [public domain](https://www.naturalearthdata.com/about/terms-of-use/) layers are grouped, reprojected and simplified.
- Cheng, R., Xiao, C., Wang, Y. & Hu, Y. (2026). [CTAmap v2](https://doi.org/10.5281/zenodo.22179207), [2026 prefecture layer](https://www.shengshixian.com/pages/d35ae5/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Shared edges are simplified and fitted to the regional outlines. Six local points come from the polygons. This source also supplies coastal detail for Hong Kong, Macau and Taiwan.
- [GeoNames cities500](https://download.geonames.org/export/dump/readme.txt), extracted 15 December 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Names are localized and coordinates projected. The detailed China map uses 363 GeoNames place and seat records. The curated table in `scripts/world_places.csv` contains 956 verified GeoNames records. Fifteen China entries provide search aliases for the detailed map. The other 941 are city points, including the US selection.
- [modood, Administrative divisions of China](https://github.com/modood/Administrative-divisions-of-China/tree/c49d495b40ac73eb1a66f6eeae5f8fd10696f035), 2023, WTFPL 2. City names and groups were adapted for the atlas.

Adapted CTAmap and GeoNames material retains [CC BY 4.0 attribution](https://creativecommons.org/licenses/by/4.0/). No endorsement is implied.

## Regenerate assets

The optional Python scripts use NumPy, Shapely 2.1+, pyproj, pyshp, Pillow, fontTools and Brotli. Put the extracted Natural Earth shapefiles with version files, `SR_LR.tif`, `T2026_prefecture.gpkg`, the cities500 archive as `geonames.zip` and Google Fonts variable TTFs in `.work/data/`. Use the lowercase font filenames from `scripts/build_fonts.py`. The snapshot SHA-256 hashes are `6a35915313444d4e669fdc147eade4eb50d67489c38c00f340d871baa624ad85` for CTAmap and `3deeaa333571cf386de4969af7b0456c7d4f7d708410bbfbd7e50f12974efa0c` for GeoNames.

```sh
python3 scripts/build_atlas.py
python3 scripts/build_cities.py
python3 scripts/build_world.py
python3 scripts/build_world_detail.py
python3 scripts/build_world_terrain.py
python3 scripts/build_world_cities.py --verify-geonames .work/data/geonames.zip
python3 scripts/build_us.py
python3 scripts/build_us_composite.py
python3 scripts/build_fonts.py
node scripts/hills.mjs
node scripts/build_banner.mjs
npm run build
```

The 1200 × 630 social preview in `public/assets/atlas-preview.png` is drawn in a fresh headless Chromium page from unmarked geography, local fonts and illustration. Update the absolute Open Graph and large-image card URLs in `index.html` if you move the site.

[Newsreader](https://github.com/google/fonts/tree/main/ofl/newsreader), [DM Sans](https://github.com/google/fonts/tree/main/ofl/dmsans), [Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc), [Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc), [Noto Sans TC](https://github.com/google/fonts/tree/main/ofl/notosanstc) and [Noto Serif TC](https://github.com/google/fonts/tree/main/ofl/notoseriftc) come from Google Fonts. Local subsets use the SIL Open Font License. Notices are in `public/fonts/`. React, React DOM, Scheduler and [GitHub Octicons](https://github.com/primer/octicons) MIT notices are in `public/licenses/`.
