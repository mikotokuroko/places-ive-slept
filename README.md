# Places I’ve slept

[Open the world map](https://mikotokuroko.github.io/places-ive-slept/) · [China edition](https://mikotokuroko.github.io/places-ive-slept/?atlas=cn)

![Places I’ve slept in light mode on desktop](media/atlas-desktop.png)

Tap a city to mark a stay. Tap again to clear it, use **+** or **−** for repeat stays, or export your map as a PNG. Click the title to see your stats.

Stays are saved only in this browser. Clearing site data removes them.

## Run locally

With Node.js 24, run `npm ci` then `npm run dev`. Use `npm run build` to generate `docs/` for GitHub Pages.

## Add an atlas

1. Put licensed data in `public/data/`. Adapt [the China loader](src/atlases/china.ts) under a new filename.
2. Set the projection, levels, labels and credits. Prefix each place ID with the atlas ID and link it to its parent.
3. Register the loader for a new `?atlas=` value in [src/main.tsx](src/main.tsx).

[Map sources, font licenses and asset builds](CREDITS.md)
