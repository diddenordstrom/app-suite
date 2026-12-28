# Tools

Run by hand when a place is added or changed; their output is committed, so neither the app nor CI needs them.

| Script | Writes | Needs |
| --- | --- | --- |
| `places.py` | `public/places/<file>.bin.gz` (heights) and `src/shared/routes.json` (routes, and borders of parks) | Python 3 with `numpy scipy rasterio`, network. Names after it make only those places |
| `parks.py` | `public/places/nationalparker.bin.gz` and `.json` (Sweden's heights, its outline and the national parks) | As above, with `pyproj shapely`, and the path to `countries-10m.json` from the npm package `world-atlas` |
| `parks_sheet.py` | `public/places/nationalparker-alla.bin.gz` and `.json` (each park by itself: heights, border, year and size) | As `parks.py`, without the path |
| `sky.py` | `src/shared/signs.json` (the twelve signs), `src/shared/figures.json` (the other constellations) and `public/places/stars.json` (the stars one can see), `public/places/stars-near.json` (fainter ones around those that are small) | The path to the unpacked npm package `d3-celestial` |
| `glyphs.py` | `public/glyphs.json` (Newsreader and Geist as outlines, with kerning) | Python 3 with `fonttools brotli uharfbuzz`, and `npm install` |
| `wall.mjs` | `public/wall/<place>.webp` (the pictures on the first page; take new ones when the paint or a view changes) | Playwright (`CHROMIUM` is the path to a browser, if it has none), and the app running (`npm run dev:rose`). Names after the address take only those |

Heights are from Copernicus DEM GLO-30 (© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA). Routes are from OpenStreetMap (© OpenStreetMap contributors, ODbL). The outline of Sweden is from Natural Earth (public domain). The stars are from the Extended Hipparcos Compilation (Anderson and Francis 2012), and the lines of the signs and constellations from d3-celestial, © 2015 Olaf Frohn, under the BSD 3-Clause License. Newsreader and Geist are under the SIL Open Font License 1.1.

A route may cross water where the map has no boat; `places.py` then goes straight to the nearest shore and says so. `thin` leaves out points that wouldn't be seen.

To add a place: add it to `PLACES` and `ROUTES` in `places.py`, run it, then describe it in `src/shared/places.ts`.
