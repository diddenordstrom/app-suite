# Tools

Run by hand when a place is added or changed; their output is committed, so neither the app nor CI needs them.

| Script | Writes | Needs |
| --- | --- | --- |
| `places.py` | `public/places/<file>.bin.gz` (heights) and `src/shared/routes.json` (routes) | Python 3 with `numpy scipy rasterio`, network |
| `glyphs.py` | `public/glyphs.json` (Montserrat as outlines) | Python 3 with `fonttools brotli`, network |
| `wall.mjs` | `public/wall/<place>.webp` (the ready-made prints on the first page) | Playwright (`CHROMIUM` is the path to a browser, if it has none), and the app running (`npm run dev:rose`) |

Heights are from Copernicus DEM GLO-30 (© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA). Routes are from OpenStreetMap (© OpenStreetMap contributors, ODbL). Montserrat is under the SIL Open Font License 1.1.

To add a place: add it to `PLACES` and `ROUTES` in `places.py`, run it, then describe it in `src/shared/places.ts`.
