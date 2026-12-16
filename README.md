# Places I’ve slept

[![React 19.3](https://img.shields.io/badge/React-19.3-087EA4?logo=react&logoColor=61DAFB)](https://react.dev/)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite 8.4](https://img.shields.io/badge/Vite-8.4-6D45D6?logo=vite&logoColor=white)](https://vite.dev/)

[Open the world map](https://mikotokuroko.github.io/places-ive-slept/) · [China edition](https://mikotokuroko.github.io/places-ive-slept/?atlas=cn)

![Places I’ve slept in light mode on desktop](media/atlas-desktop.png)

Tap a city to mark a stay. Tap again to clear it, use **+** or **−** to adjust the count, or export your map as a PNG. Tap the title or **See statistics** under the map preview to view your stats and export them as a PNG.

Stays are saved only in this browser. Clearing site data removes them.

## Missing a city?

The map doesn’t include every city yet. [Request a city](https://github.com/mikotokuroko/places-ive-slept/issues/new?template=city.yml) with its name and country or region. A local spelling or a link to a public map helps us find the right place.

Have another idea? [Suggest an improvement](https://github.com/mikotokuroko/places-ive-slept/issues/new?template=suggestion.yml) or [browse existing requests](https://github.com/mikotokuroko/places-ive-slept/issues).

GitHub issues are public. Please leave out your stay history and private addresses.

## Run locally

With Node.js 24, run `npm ci` then `npm run dev`. Use `npm run build` to generate `docs/` for GitHub Pages.

<details>
<summary>Add a country or cities to the world map</summary>

1. **Check the existing inventory.** Look for the two-letter code in `DESTINATIONS` in [build_world.py](scripts/build_world.py). For a country already present, skip to step 3. A country with no listed city still has a counter.
2. **For a new outline**, add its stable code to `DESTINATIONS`, update the expected inventory size (currently 249), and verify that `tag` groups the correct Natural Earth map units. Use `CODES` for exceptions and supply a country record in `read_natural_earth` if the default name lookup misses it. Inspect the context polygons and any special groups. Antarctica is explicitly excluded and its ID is reserved. Review the three names, aliases and framing in `make_place`, `SHORT_NAMES`, `EXTRA_ALIASES` and `FOCUS`. With the [source files](CREDITS.md#regenerate-assets) installed, run `python3 scripts/build_world.py`. Check the generated `world:XX` under `world:root` and the neighboring borders.
3. **For point cities**, add rows to [world_places.csv](scripts/world_places.csv) in label priority order. Supply code, numeric GeoNames ID, English, Simplified and Traditional names, optional aliases separated by `|`, longitude and latitude. Run `python3 scripts/build_world_cities.py --verify-geonames .work/data/geonames.zip`. The ID is `world:XX:<GeoNames ID>`. Keep IDs when renaming. Record a verified replacement only in `mergedIds`. Unknown IDs stay saved outside current totals.
4. **Check special cases.** Ordinary countries need no React, route or renderer edits. US cities also require [state assignments](scripts/us_states.json) and a rebuilt composite. The China CSV entries supply aliases to the regional tree. Hong Kong and Macau each use a single counter. Follow [the full build order](CREDITS.md#regenerate-assets) for changes to these layers. For a new subdivision layer, include its full parent tree and projected anchors in [the index builder](scripts/build_world_index.mjs) and connect the matching paths with `deferGeometry` in [world.ts](src/atlases/world.ts). Keep ID and parent data available before downloading paths.
5. **Verify.** Update credits and run `python3 scripts/build_fonts.py` for changed labels. Refresh the banner if the world silhouette changed. Run `npm run build`, `node --test scripts/*.test.mjs` and `node scripts/atlas.browser.mjs` with Playwright Chromium installed (or set `CHROMIUM_PATH`). The dev and build scripts regenerate `public/data/world-index.json`. Restart dev after regenerating data. Check the new place in all three languages, search, drill in and back, edit twice, reload, and check totals and PNGs.

</details>

<details>
<summary>Add a new atlas</summary>

1. Put licensed data in `public/data/`. Adapt [the China loader](src/atlases/china.ts) under a new filename.
2. Set the projection, levels, labels and credits. Prefix each place ID with the atlas ID and link it to its parent.
3. Register the loader for a new `?atlas=` value in [src/main.tsx](src/main.tsx).

</details>

[Map sources, font licenses and asset builds](CREDITS.md)
