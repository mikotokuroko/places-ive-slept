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
<summary>Add a new atlas</summary>

1. Put licensed data in `public/data/`. Adapt [the China loader](src/atlases/china.ts) under a new filename.
2. Set the projection, levels, labels and credits. Prefix each place ID with the atlas ID and link it to its parent.
3. Register the loader for a new `?atlas=` value in [src/main.tsx](src/main.tsx).

</details>

[Map sources, font licenses and asset builds](CREDITS.md)
