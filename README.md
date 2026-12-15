# Places I’ve slept

A static, browser-local travel atlas built with React, TypeScript and Vite. The first dataset covers 31 province-level regions and 369 local travel areas in 中国. Opening a region zooms in without recording a stay. Tap a city’s outline or label to record one stay, and tap it again to remove all its stays. **Undo** restores the exact number removed. Use + and − for repeat stays. The searchable list lets you edit a city without toggling it. Select the same list entry again to return to the **Region only** counter for an unspecified stay.

The title stays in English. The interface supports English, 简体中文 and 繁體中文. Place names remain in Chinese in every language. Both scripts are searchable. Appearance follows the system unless you choose light or dark.

## Run and verify

Use Node 24 and npm. The generated maps and subset fonts are already included.

```sh
npm ci
npm run dev
npm test
npm run build
npx playwright install chromium webkit
npm run test:browser
```

`npm run build` typechecks and generates the relative-URL site in `docs/`. Serve that folder beneath the project path with `node tests/serve.mjs`. GitHub Pages can publish `main` → `/docs`. To run the interaction checks against the published instance, pass its full HTTPS project URL with a trailing slash to `npm run test:browser --`. The browser suite uses fresh isolated contexts, exercises the PNG clipboard, and writes temporary files under ignored `.work/`.

Only the static build runs on Pages. The development and preview servers bind to loopback by default. Vite is pinned at 8.4.3. A dependency test checks all installed and locked Vite versions against the patched minimum for [CVE-2026-140097](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7).

## Data and controls

- The first visit in a new browser starts blank. `StayStore` writes direct counts under `places-ive-slept:v2:<atlas-id>` in localStorage. Old boolean selections migrate to one unspecified stay each. When there is exactly one unspecified stay and no named child, the first named stay takes its place. Extra unspecified stays count separately. Parents aggregate their descendants once. No visit data is included in the URL, bundled data or network requests.
- Counts from earlier editions for 香港, 澳门 and 台湾 remain in local storage through edits. They are excluded from this map, search, counts and PNGs.
- Settings use a separate local key. Clearing website data removes these records. Blocked writes fall back to memory, corrupt entries are ignored, and unknown newer versions are left intact.
- Use arrow keys on the map, Enter or Space to choose, and Escape or the back button to return. Tapping the map outside the current region also returns to the previous view. Reduced motion changes framing immediately. The map and list use identical IDs. Exact counts stay accessible even where a small shape has no printed label.
- The national map sums stays per region. Drilling in shows that region’s city boundaries and fills by city. The legend is fixed at 0, 1, 2–3, 4–7 and 8+. The four clay and ochre fills stay identical across themes. Unvisited areas use parchment by day and warm gray at night.
- Export generates a 2400-pixel-wide PNG in the browser with the same projection, colors, typography and attribution. In a region you can switch between the current area and the whole country. Copy needs a secure context and browser permission. Download or press and hold the preview on iOS if copying is unavailable. Native file sharing appears when supported.

## Add the next atlas

1. Put the licensed local data in `public/data/` and write `src/atlases/next.ts` exporting `loadNext(base: string): Promise<AtlasDefinition>`. Use `src/atlases/china.ts` for the adapter shape. Give the atlas a unique ID, ordered level names, sources, credit line, projection and label policy. Return a bounded root and a flat node array. Stable IDs must start with the atlas ID and a colon. Every other node has a parent ID, name, projected point and optionally other localized names and search aliases.
2. Project the whole dataset into the same plane, positive y down, with bounds `[left, top, right, bottom]`. Geometry is SVG path data with even-odd interiors. Set `labelPoint` and `radius` for an in-area label. A leaf with just a point uses the marker layout. Context layers are optional.
3. Register and select it at the entry point. The existing store, navigation, map and PNG renderer follow relationships at any depth.

```tsx
const atlas = registry.register(await loadNext(import.meta.env.BASE_URL))
root.render(<App atlas={atlas}/>)
```

`tests/fixture.mjs` registers an additional depth and reuses local IDs in another namespace. `tests/render-fixture.mjs` exercises the real controller and PNG pipeline with that dataset. Neither fixture is included in the shipped site.

## Geography and credits

The map uses an Albers equal-area projection centered on 105° E with standard parallels at 25° N and 47° N. Names, coastlines and administrative boundaries differ by source. The atlas groups areas for travel records. Some prefectures are listed under their administrative seat. The four regions with one child reuse the regional outline. Offshore details are generalized.

- [Natural Earth](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/) supplies Admin 1 and Land 5.1.1, Rivers 5.0.0 and shaded relief SR_LR file 2.0.0. All are [public domain](https://www.naturalearthdata.com/about/terms-of-use/). Region polygons are grouped, projected and simplified.
- Cheng, R., Xiao, C., Wang, Y. & Hu, Y. (2026). [CTAmap v2](https://doi.org/10.5281/zenodo.22179207), [publisher’s 2026 prefecture layer](https://www.shengshixian.com/pages/d35ae5/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Adapted by projecting, simplifying shared edges and fitting to the regional outlines. Six local points come from the polygons.
- [GeoNames cities500](https://download.geonames.org/export/dump/readme.txt), extracted 15 December 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The atlas selects 363 place and seat records, localizes names and projects their coordinates. Administrative seats can fall outside simplified coastlines or regional groupings. The clickable labels use independently verified interior points.
- [modood, Administrative divisions of China](https://github.com/modood/Administrative-divisions-of-China/tree/c49d495b40ac73eb1a66f6eeae5f8fd10696f035), 2023, WTFPL 2. City names and groups were adapted for this atlas.

The adapted CTAmap and GeoNames material retains [CC BY 4.0 attribution](https://creativecommons.org/licenses/by/4.0/). No endorsement is implied.

## Regenerating the bundled assets

The optional Python build scripts use NumPy, Shapely 2.1+, pyproj, pyshp, Pillow, fontTools and Brotli. Place the extracted Natural Earth files, `T2026_prefecture.gpkg` and Google Fonts variable TTFs in `.work/data/`. The CTAmap input has SHA-256 `6a35915313444d4e669fdc147eade4eb50d67489c38c00f340d871baa624ad85`. Use the fonts’ lowercase filenames from `scripts/build_fonts.py`.

```sh
python3 scripts/build_atlas.py
python3 scripts/build_cities.py
python3 scripts/build_fonts.py
node scripts/hills.mjs
node scripts/build_banner.mjs
npm run build
```

The static 1200 × 630 preview in `public/assets/atlas-preview.png` is generated in a fresh headless Chromium page. It uses the public unmarked geography, local type and illustration only. Open Graph and large-image card tags live directly in `index.html`. Update the absolute metadata URLs if you move the site.

[Newsreader](https://github.com/google/fonts/tree/main/ofl/newsreader), [DM Sans](https://github.com/google/fonts/tree/main/ofl/dmsans), [Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc), [Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc), [Noto Sans TC](https://github.com/google/fonts/tree/main/ofl/notosanstc) and [Noto Serif TC](https://github.com/google/fonts/tree/main/ofl/notoseriftc) come from Google Fonts. Local subsets are licensed under the SIL Open Font License. Notices are in `public/fonts/`. React, React DOM and Scheduler MIT notices are in `public/licenses/`.
