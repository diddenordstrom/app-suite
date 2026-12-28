---
title: Röse, mountains and trails as painted prints
summary: Decisions behind Röse: real terrain under paint that follows the heights or is splattered, one-offs that come from a number, painting in the browser with lines as vectors in the PDF, free downloads, and a newsletter with nothing but an address
type: decision
status: accepted
updated: 2026-12-28
---

# Röse: painted prints of mountains and trails

There are plenty of city maps for the wall. Röse does mountains and trails instead, for those who walk and those who furnish: real height lines over paint in calm colours, the way one went, and words of one's own. Named for the cairns that mark a trail in the mountains. Folder `apps/rose`, image `rose`, host `rose.didrik.dev`. In beta, and the app says so on both its pages.

## The look

- **Paint, not a map in a frame.** The first version had black frames, wide capitals and coordinates, like most map posters. It was too hard, and too much like others. Paint with uneven edges, a serif in lower case and much empty paper took its place.
- **Two motifs.** *Höjd* paints the mountain itself in three shapes, by height. *Splatter* lets the paint land where it wants, with the lines running through it. Passed over: ridges behind each other (one couldn't tell which mountain it was), dry brush strokes, a height profile as the motif.
- **Six palettes named for animals:** Utter, Isbjörn, Padda, Räv, Humla, and Grävling, which is black and white: no paint, only the lines, and so no motif or version to pick (called Tvättbjörn at first, until it gave way to an animal that lives here; old links still work). Each of the others has four paints, a colour for the route and one for the wall around the print (`shared/palettes.ts`).
- **The route** is whole, dashed or left out, in the palette's colour or another. Dashes have the same colour as the whole line would; only black ones turn light on dark paint, as the height lines do.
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

## The parks as a checklist

One by one, the parks can have several palettes and say when one was there.

- **Mixed palettes are dealt by chance** (`dealt` in `shared/parks.ts`): one picks which to use, and gets about as many of each with none beside or above its like. Dealing again gives another number, which stands in the address.
- **Any park can have a palette of its own,** also when the others share one. It keeps it when the others change, until it is taken back.
- **A text of one's own** can stand under a name instead of the year and size, which the others keep. It says nothing about having been there, so it isn't counted as a visit and is kept apart from the dates.
- **All 31 are always in the list,** under *Park för park* or a tab of its own on a phone; it used to be folded away and was hard to find.
- **When you went takes the place of the year and size** under the names. A park without a date gets a line to fill in with a pen, so the print works as a checklist on the wall as well as on the screen.
- **Only those visited in colour** is a choice: the others are drawn with lines alone.

## On a phone

Every print can also be the background of a phone: *Mobil* among the sizes, a JPG of 1440 × 3120, as tall as the tallest phones (others cut a little from it).

- **The same picture, further down** (`shared/phone.ts`), so that the clock has the empty space above it. The preview shows a faint clock there, which isn't in the file. Star signs have a page of their own, since their colour and trails fill the screen.
- **On warm paper, not white,** since white glares on a screen.
- **Light or dark** (`shared/night.ts`), for every kind of print, and only on a phone: paper is what it is. By night the paper is nearly black with a little of the palette in it, and the paints are turned around, so that the valleys are dark and the summit shines. The same picture only dimmed turned grey, with a hole where the summit is. The lines are a little stronger than by day, since light lines on dark paint look thinner, and light on all but the summits. Black trails turn light where they would be lost. A photo keeps its own light; only the paper around it is dark. A background doesn't change by itself with the phone, so whoever wants both saves two.
- **Handed over, not downloaded,** where the browser can: a download on an iPhone ends up among files, and a background is chosen among pictures.
- Lying prints and other file types are not offered for it.
- **A kit of them** (`/bakgrunder`): the six mountains and the map of the parks in one palette, or the twelve star signs, with or without names. Handed over together on a phone, else in a ZIP that the browser packs itself (`shared/zip.ts`), so the server still never sees them. Pressing one of them opens it on its own.

## How it is used

First a wall with ready-made prints, which says what this is without explaining, then the print in its own terrain, where it is changed. What is chosen stands in the address, so a print can be linked to. The words don't: they stay in the tab, except the list of parks one has been to, which grows over the years and is kept in the browser. None of it is ever sent. Once something is written, a line under it says that a link doesn't carry it.

**A photo of one's own is never saved,** so it goes when the page is loaded anew; the page then says so. If the same photo is picked again, known by its size, its words and its crop come back. Another photo begins without words.

**The reader is "ni",** for one seldom walks alone; "du" is not used.

Where the crop is moved by dragging, the arrow keys move it too.

The first page goes from the mountains and outwards: mountains and trails, several on one print, whole ranges, national parks, a place of one's own, photos, star signs, and last the backgrounds for a phone, which are made of all the others. How it works and the questions come after.

On a wide screen the print stays in view while the panels scroll. A phone on its side has them beside each other. A search puts what is called what one has written first, and Enter goes there.

A link in a chat shows three of the prints (`public/dela.jpg`), and each print names its tab.

## Places of one's own (an experiment)

Any place in the world, found by name or coordinates, or one of eight whole ranges. It is marked as an experiment, since nobody has looked at the result.

- **The browser fetches everything itself**, so our server does no work and keeps nothing: names from Nominatim (once for each search, never while typing), heights from Terrain Tiles, trails from Overpass with Waymarked Trails when it is too busy. The page says that they learn what is looked for.
- **The settings are worked out from the heights** (`shared/auto.ts`): where each paint begins, how much is evened out and the metres between lines. It suits mountains and islands; on ground with less than 90 m between low and high the page suggests Splatter. The places on the wall keep their settings made by eye.
- **Trails are looked for, not promised.** The page says so, and asks people to check that it is the way they went. First comes the one that goes most around the middle. From further out than 35 km across there are none.
- **The crop** is moved by dragging the print, and made closer or wider with two buttons. The trail that is drawn stays when the crop changes, though another one may then be closer to the middle.

## Several walks in one print

Two to four mountains or trails on one page (`/flera`), for those who walked day after day. They stand in the order they were walked.

- **The number decides the layout** (`shared/several.ts`): two and three go from side to side with their words beside them, four stand in a square with their words under. A test holds the words off the pictures and off each other.
- **Each is a print of its own, made small**: the same paint, with lines, trail and names drawn bolder and fewer height lines, so that nothing gets lost. All that is said of a print holds for them too, one-offs included.
- **One palette for all, or one each.** A common title, and a row of one's own for each walk, for a date. The rows follow their walk when the order changes.
- **All of Kungsleden** is ready-made: Abisko – Vakkotavare, Saltoluokta – Kvikkjokk, Kvikkjokk – Ammarnäs and Ammarnäs – Hemavan, 440 km. The parts are places like any other (`part` in `places.ts`), but aren't on the wall; one finds them by searching. Between the first two one takes a bus and a boat, so nothing is drawn there. Their climb isn't given, since heights this coarse would say too little.
- Places of one's own can't be among them yet.

## Photos

A photo as a print (`/foto`): ours, which hang on the first page, or one of the visitor's own.

- **One's own photo never leaves the browser.** It is read, cut and developed there (`shared/photo.ts` in a worker), so there is nothing to store, look through or delete. It is gone when the page is loaded anew, and the page says that it isn't sent.
- **Three edges:** straight with a white border, faded out into the paper, or seen through a splatter, which has numbers like the painted ones. Upright or lying, moved by dragging.
- **The photo's own colours, or mixed from a palette:** every tone goes from the darkest paint to the lightest, and what is pink takes the colour of the trail, so a photo can hang beside a mountain. Flat fields of paint were tried and passed over, since the mountains in the photo were lost.
- **It warns when a photo has too few dots** for the size (under 100 to an inch). Ours start in the largest size they are sharp in.
- **Ours are saved without anything about where, when or with what they were taken.** A new one is a file in `public/photos`, a row in `PHOTOS` and its names in `strings.ts`.

## All national parks

- **Sweden on one print** (`/nationalparker`), with every national park in its place. The country is painted by height and ends at its own borders; the largest parks have their true shape, and the small ones are dots, or they wouldn't be seen. There are 31 since Nämdöskärgården was opened in 2025.
- **The names are there from the start,** since they are what one is after, and can be taken away. They stand in the same spots whatever is painted; a test checks that all have room.
- **On a map or one by one.** The second shows each park by itself, in its own scale and painted by its own heights, with its year and size; one splatter over them all left some of them empty, so there each has a cut of its own. They stand from north to south. 31 parks and a title over four squares fill 5 × 7 or 7 × 5 exactly, which is how both an upright and a lying print work out.
- **Where a park is mostly water,** the shapes are what stands out of it.
- **Its own page and data** (`shared/parks.ts`, `tools/parks.py`, `tools/parks_sheet.py`), not a place: it has no trail, and is drawn in SWEREF 99 TM so that Skåne and Lappland are to the same scale.

## Constellations and star signs

- **Constellations come first, star signs after them.** Twelve that people know from the night sky (the Big Dipper, Orion and his belt, Cassiopeia and others) and the twelve of the zodiac share a page, `/stjarnbilder`; links to `/stjarntecken` lead there. The Big Dipper, the belt and the Pleiades aren't constellations of their own but are what people look for, so they have lines of their own in `tools/sky.py`.
- **With or without the sky around.** Off to begin with. The stars around are real and in their places (`fieldOf`), but there are only as many as there is room for, and they are always smaller and fainter than those of the figure; drawn by how bright they are, Sirius outshone Orion. Only the figure has lines. Three ways were tried: a few close by looked like dust, and further out the figure lost its strength.
- **Small ones borrow fainter stars** (`stars-near.json`), since few that one can see are that close to the belt, the Pleiades or the Lyre.
- **A circle, not a sun,** behind a constellation: the sun only passes through the zodiac.
- **A department of its own**, and simpler than the mountains on purpose: one colour, a few stars and a name. Height lines around the stars and a splatter over them were tried first; they showed the technique and not the sign.
- **Real stars, not a drawing.** Each stands where it stands in the sky, north up and east to the left as one sees it from the ground, and its dot is larger the brighter it is (`shared/sky.ts`, `tools/sky.py`). The dates are the usual ones of the zodiac.
- **Four looks:** drawn, only the stars, in the sun, and with the trails they leave as the sky turns. All twelve can also stand on one print.
- **Any colour behind.** The ink is worked out from it, so that it always can be read. The colour goes all the way out, or has the edges a photo can have. A splatter always lands under the stars, whatever its number: around them there is colour of its own.
- **The words are one's own.** To the right stands the brightest star until something else is written, like the name of a child.
- **Colour all the way out needs bleed:** the PDF has 3 mm more on each side, marked so that a print shop finds it and nobody else sees it (`TrimBox` and `CropBox`).

## Questions and answers

- **"Så blir tavlorna till"** stands above them on the first page: an algorithm draws from measurements that are published, and where each of them comes from.

At the foot of the first page. The first is whether the prints are made by AI. They are not: map data is simplified to lines, and an algorithm paints with set palettes, so no AI service is used for any print and none has to exist for the site to work. AI has helped with working out the algorithms and building the site, and the answer says so.

## Names of the peaks

- **Yes or no, under the text, and no from the start.** A small triangle and the name, for the peaks one would look for; the places on the wall have a list of their own (`peaks` in `places.ts`, from OpenStreetMap), the most important first.
- **Each name finds its own spot and colour** (`names.ts`). Of eight spots around the peak it takes the one with the most even paint, off the trail and off other names. It is light on dark paint and ink on light, with a glow in the paint's own colour that hides the lines behind it; the contrast is at least 5:1 in every palette, and a test holds it there. A name without room is left out.
- **On places of one's own** the peaks are asked for only when somebody says yes, from Overpass with Nominatim when it is too busy, and not for whole ranges. Lesser tops right beside a higher one are left out.

## Sámi names

- **Kebnekaise or Giebmegáisi,** with one press beside the title. The neighbouring peaks follow along where OpenStreetMap has their Sámi name. Both Giebmegáisi and Giebnegáisi are in use; the first is the more common, and both are found by the search.
- Only for a place that has its name in `shared/places.ts` (`sami`), so none is guessed.

## A palette of one's own

- **Five colours,** changed one by one or pasted all at once, as codes or as a link that has them in it. They are sorted from light to dark; of five or more the strongest becomes the trail. Fewer are blended into four paints, and the trail gets the one of ours that stands out the most.
- **The colours are the palette's name in the address,** so it can be linked to and works wherever a palette does. The last one is kept on the device and nowhere else.
- **Ink is worked out** from the darkest colour, and darkened until it can be read on white, whatever was chosen.

## Colour before picture

The palette is chosen first, since black and white has no paint and so no choice of picture; that choice is then not shown at all. In the same way the trails are not shown when none is to be drawn.

## The icon

A cairn of four stones in the paints of Utter, the top one in the colour of its trail. The files have names of their own (`rose-icon…`), because phones keep an old icon for as long as its address is the same: a new icon needs a new name. `icon.svg` and `apple-touch-icon.png` are the same pictures, for browsers that guess.

## File types

PDF is the first choice; JPG, TIFF and SVG are there because print shops differ, and some take no PDF. All are made in the browser, from the same marks and the same painting.

- **JPG and TIFF** say their size on paper: 300 dots to an inch at 21 × 30, 240 at 50 × 70 and 180 at 70 × 100. A larger print is seen from further away, and an uncompressed TIFF stays under the 150 MB that some shops take.
- **A TIFF is made in strips**, since a phone can't hold the whole print in one canvas. A JPG has to be, so on a phone that can't it gets fewer dots.
- **SVG** has the lines and letters as shapes and the paint as a picture under them.

## Seeing it large

A tap on the print lifts it off the wall until it nearly fills the screen, with everything else in shade; a tap anywhere puts it back. It is painted anew, finer, while it rises. With reduced motion it only fades.

## Words that can be read

- **Every print says so when its smallest letters become too low on the paper chosen,** how high they are, and which size to go up to, with a button for it. The limit is capitals of 1.8 mm, about seven points. It is reckoned from the words that are on the print (`tooSmall` in `shared/print.ts`), so it goes for one's own long lines too, and for prints yet to come.
- It recommends and never stops anyone. The credit and the number are left out: they are small print on purpose.

## Credits

OpenStreetMap and Copernicus have to be named. A small line does it on every print, and the first page has the whole wording.

## Free, and what is asked for afterwards

The PDF is free and needs no account or address. When it has been downloaded, and not before, there is a button for a coffee (`COFFEE_URL`; without one there is no button) and a field for a newsletter.

- The server keeps the address, the language, when they said yes, and a token. Every letter must have the link `/avsluta/<token>`, which asks once and deletes the row.
- The answer is the same for an address that is there already, and one visitor can send in ten an hour.

## Open

- **Sending the newsletter.** Nothing sends mail yet, so no address has been confirmed by its owner. The first letter should ask for that before anything else is sent.
- **Photos:** the original of the first one, for prints larger than 21 × 30; and photos and mountains together in one print.
- **Several in one:** Kungsleden by the stages one walked, hut to hut; and places of one's own among them.
- **Places of one's own:** a route from a GPX file; and names the map lacks (Sylarna is there only by its highest peak).
- **A test print** on paper, above all of the thinnest lines at 21 × 30.
- **The portfolio** doesn't list Röse yet.
