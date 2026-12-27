---
title: Röse, prints of mountains and trails drawn in the browser
summary: Decisions behind Röse: height data and routes kept as small files, one drawing for screen and PDF, a wall of ready-made prints that leads to a map, free PDFs, and a newsletter with nothing but an address
type: decision
status: accepted
updated: 2026-12-27
---

# Röse: prints of mountains and trails

There are plenty of city maps for the wall. Röse does the same for mountains and trails: the ground from above or as lines one behind the other, the way one went in red, and words of one's own. Named for the cairns that mark a trail in the mountains. Folder `apps/rose`, image `rose`, host `rose.didrik.dev`.

## How it is used

- **First the wall, then the map.** The first page is a wall with ready-made prints, which says what this is without explaining. A print opens in its own terrain, where it is changed. Chosen from two mocks: a shop with a form beside each print, and a map without a first page. The first was ordinary, the second put a newcomer in the middle of a tool.
- **Two pictures and one extra.** From above or lines, and a height profile on top of either. A place with more than one way up asks which.
- **Four rows of words**, all of them changeable. An empty row takes no room.
- **The nearest known trail, not one's own track.** Routes come from OpenStreetMap. Uploading a track would be more exact, but is much more to build and to ask for.
- What is chosen stands in the address, so a print can be linked to. The words don't: they stay in the tab.

## How a print is made

- **The browser draws it.** The server never sees what somebody makes, and needs no power for it. Drawing takes about a tenth of a second.
- **One drawing for screen and paper.** `shared/scene.ts` and `shared/print.ts` give paths in centimetres on 50 × 70; a canvas shows them and `shared/pdf.ts` writes them to a PDF for each size. All lines, so it is sharp at 70 × 100.
- **Letters are outlines** (Montserrat, made into `glyphs.json`), so nothing depends on a font being there, and the PDF needs no library. Letters outside Latin are left out, and the app says which.
- **No transparency.** Lines that fade are lighter ink, since some printers handle transparency badly.
- **Heights are squares of 25 m** around a place (170 m for Kungsleden), as steps in a gzipped file of 100 to 400 kB, with a coarser one for the land around. From Copernicus DEM GLO-30, which covers the world, so sharp peaks come out a little rounded.
- **A place is data**: a line in `tools/places.py` and one in `shared/places.ts` for how it is cropped, how close the lines are and how much the heights are exaggerated. Those were set by eye; the four places needed quite different ones.

## Credits

OpenStreetMap and Copernicus have to be named. A small line under the frame does it on every print, and the first page has the whole wording.

## Free, and what is asked for afterwards

The PDF is free and needs no account or address. When it has been downloaded, and not before, there is a button for a coffee (`COFFEE_URL`; without one there is no button) and a field for a newsletter.

- The server keeps the address, the language, when they said yes, and a token. Every letter must have the link `/avsluta/<token>`, which asks once and deletes the row.
- The answer is the same for an address that is there already, and one visitor can send in ten an hour.

## Open

- **Sending the newsletter.** Nothing sends mail yet, so no address has been confirmed by its owner. The first letter should ask for that before anything else is sent.
- **Any mountain.** Finding trails near a place and a good crop by itself, instead of four places set by hand.
- **The portfolio** doesn't list Röse yet.
