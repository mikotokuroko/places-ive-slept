# Geography and credits

The world uses Web Mercator centered on Greenwich. The overview frames 84° N to 60° S and expands to show Antarctica if it has a stay. Mercator enlarges areas near the poles. Some country views focus on principal islands or the mainland. The US uses a composite Albers projection, with Alaska at 30% scale and the main Hawaiian islands at mainland scale. Standalone China uses Albers equal-area centered on 105° E with standard parallels at 25° N and 47° N. Names, coastlines and boundaries vary by source. The atlas groups areas for travel records. Some prefectures use the name of their administrative seat. Offshore detail is generalized.

- Natural Earth [Admin 0 Map Units, Countries and Scale Rank Minor Islands](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-details/), [Admin 1](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/) and Land 5.1.1 provide the base polygons. [Lakes](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-lakes/) and Rivers 5.0.0 provide the Great Lakes, Lake Saint Clair and river details. Shaded relief uses SR_LR 2.0.0. [Populated Places 5.1.2](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/) supplies additional names and translations. These [public domain](https://www.naturalearthdata.com/about/terms-of-use/) layers are grouped, reprojected and simplified.
- Cheng, R., Xiao, C., Wang, Y. & Hu, Y. (2026). [CTAmap v2](https://doi.org/10.5281/zenodo.22179207), [2026 prefecture layer](https://www.shengshixian.com/pages/d35ae5/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Shared edges are simplified and fitted to the regional outlines. Six local points come from the polygons. This source also supplies coastal detail for Hong Kong, Macau and Taiwan.
- [GeoNames cities500](https://download.geonames.org/export/dump/readme.txt), extracted 15 December 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Names are localized and coordinates projected. The detailed China map uses 363 GeoNames place and seat records. The curated table in `scripts/world_places.csv` contains 956 verified GeoNames records. Fifteen China entries provide search aliases for the detailed map. The other 941 are city points, including the US selection.
- [modood, Administrative divisions of China](https://github.com/modood/Administrative-divisions-of-China/tree/c49d495b40ac73eb1a66f6eeae5f8fd10696f035), 2023, WTFPL 2. City names and groups were adapted for the atlas.

Adapted CTAmap and GeoNames material retains [CC BY 4.0 attribution](https://creativecommons.org/licenses/by/4.0/). No endorsement is implied.

## Fonts and software

[Newsreader](https://github.com/google/fonts/tree/main/ofl/newsreader), [DM Sans](https://github.com/google/fonts/tree/main/ofl/dmsans), [Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc), [Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc), [Noto Sans TC](https://github.com/google/fonts/tree/main/ofl/notosanstc) and [Noto Serif TC](https://github.com/google/fonts/tree/main/ofl/notoseriftc) come from Google Fonts. Local subsets use the SIL Open Font License. Notices are in `public/fonts/`. React, React DOM, Scheduler and [GitHub Octicons](https://github.com/primer/octicons) MIT notices are in `public/licenses/`.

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
