---
title: Röse, mountains and trails as painted prints
summary: Decisions behind Röse: real terrain under paint that follows the heights or is splattered, one-offs that come from a number, painting in the browser with lines as vectors in the PDF, free downloads, and a newsletter with nothing but an address
type: decision
status: accepted
updated: 2026-12-27
---

# Röse: painted prints of mountains and trails

There are plenty of city maps for the wall. Röse does mountains and trails instead, for those who walk and those who furnish: real height lines over paint in calm colours, the way one went, and words of one's own. Named for the cairns that mark a trail in the mountains. Folder `apps/rose`, image `rose`, host `rose.didrik.dev`. In beta, and the app says so on both its pages.

## The look

- **Paint, not a map in a frame.** The first version had black frames, wide capitals and coordinates, like most map posters. It was too hard, and too much like others. Paint with uneven edges, a serif in lower case and much empty paper took its place.
- **Two motifs.** *Höjd* paints the mountain itself in three shapes, by height. *Splatter* lets the paint land where it wants, with the lines running through it. Passed over: ridges behind each other (one couldn't tell which mountain it was), dry brush strokes, a height profile as the motif.
- **Four palettes named for animals:** Utter, Isbjörn, Padda, Räv. Each has four paints, a colour for the route and one for the wall around the print (`shared/palettes.ts`).
- **The route** is whole, dashed or left out, in the palette's colour or another. Dashes without a colour of their own are dark on light paint and light on dark, as the height lines are.
- **What can be pressed looks like dried paint:** corners that differ, a darker edge, plum instead of black. Colours come from tokens, and the wall behind a print follows its palette.

## Standard and one-offs

- **Standard** is one picked by eye for each place. **Unik** is painted from a number between 1 and 9999.
- **The same number is always the same painting,** on every screen and at every size. Everything is reckoned in centimetres, and all chance comes from `dice(number)` in `shared/paint.ts`. The number stands in the address and in small print on the print. A change to `dice` or to the order it is rolled in would paint over what people have saved; a test keeps an eye on the first.
- For Höjd a number moves the shapes beside the lines and changes how much of each there is, like a print pulled by hand.
- A lock keeps a finger from painting over one that has been found, and the one before can be had back.

## How a print is made

- **The browser paints it,** in a worker. The server never sees what somebody makes, and needs no power for it. A preview takes about half a second, a 50 × 70 for print about five on a laptop, and longer on a phone.
- **Paint is a picture, all else is lines.** The PDF holds the painting as a JPEG with lines, route and letters as vectors on top (`shared/pdf.ts`), so they are sharp at 70 × 100. The largest painting stays under what a phone's canvas can hold.
- **Letters are outlines** (`glyphs.json`), so nothing depends on a font being there, and the PDF needs no library. Letters outside Latin are left out, and the app says which.
- **Paper is white in the PDF** and slightly warm on screen, so nobody prints a tint over the whole sheet.
- **Heights are squares of 25 m** around a place (170 m for Kungsleden), from Copernicus DEM GLO-30, with a coarser set for the land around. Sharp peaks come out a little rounded.
- **A place is data**: a line in `tools/places.py` and one in `shared/places.ts` with its crop and the heights where each paint begins. Those are set by eye.
- **Borders where they are the point.** Treparksmötet is where three national parks meet, which a print of only ground and trail wouldn't show, so it has their borders as small dots. `BORDERS` in `tools/places.py` follows them out from the point; other places have none.
- **The nearest known trail, not one's own track.** Routes come from OpenStreetMap. Uploading a track would be more exact, but is much more to build and to ask for.

## How it is used

First a wall with ready-made prints, which says what this is without explaining, then the print in its own terrain, where it is changed. What is chosen stands in the address, so a print can be linked to. The words don't: they stay in the tab.

## Credits

OpenStreetMap and Copernicus have to be named. A small line does it on every print, and the first page has the whole wording.

## Free, and what is asked for afterwards

The PDF is free and needs no account or address. When it has been downloaded, and not before, there is a button for a coffee (`COFFEE_URL`; without one there is no button) and a field for a newsletter.

- The server keeps the address, the language, when they said yes, and a token. Every letter must have the link `/avsluta/<token>`, which asks once and deletes the row.
- The answer is the same for an address that is there already, and one visitor can send in ten an hour.

## Open

- **Sending the newsletter.** Nothing sends mail yet, so no address has been confirmed by its owner. The first letter should ask for that before anything else is sent.
- **Any mountain.** Finding trails near a place and a good crop by itself, instead of places set by hand one at a time.
- **A test print** on paper, above all of the thinnest lines at 21 × 30.
- **The portfolio** doesn't list Röse yet.
