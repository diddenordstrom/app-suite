---
title: Fartlek gets its own landing page on the portfolio, built from live components
summary: /fartlek on the portfolio shows Fartlek's real pages in phone and browser frames (iframes on a recorded demo, no screenshots), a dark hero in both themes, light/dark/auto; formulas and studies at /fartlek/formler
type: decision
status: accepted
updated: 2026-12-22
---

# Fartlek gets its own landing page on the portfolio

## Decision (redesigned 2026-12-22)

- **`/fartlek` is short.** A slogan, one line, one button and three phones; then a website on a computer and a phone, three steps from race to session, five views that show whether the training works (rows to press; on a phone the screen opens under the row), the prediction's three models, a suggestion turned down, the calculators, five questions and the demo. One thing per section, little text: the first version told everything at once.
- **Fartlek's real pages, not copies of its components.** Every phone and browser window is an iframe with Fartlek's own pages, shell and stylesheet from `apps/fartlek`, on recorded API answers. How it works and when to record again: [the demo's README](../../apps/portfolio/src/client/fartlek-demo/README.md).
- **The text sounds like someone explaining the app to a friend.** Whole sentences that say what you do or see. The first draft read as written by an AI, so avoid: paired slogans ("Fartlek suggests. You decide."; only the hero has one), a question answered with a command, "X is Y. Do A, without B", a punchline at the end of a paragraph, and figures of speech such as "shows its cards". Read it aloud in Swedish before shipping.
- **The reviews are a joke, and say so.** Other training apps show customer reviews; Fartlek has none, so its one developer reviews it under several aliases, with stars from "Lapp Store" (a paper note as its logo; "Yapp Store" in English) and an average worked out from them. The note below says who wrote them and must stay: without it they would be fake reviews. The owner asked for their first name there, an exception to the no-names rule for this section only.
- **It shows that Fartlek is a website.** Computer and phone side by side, with the address in the window, and the text says so.
- **Light, dark or auto.** The page follows the visitor's system until they choose: a sun/moon button in the header, all three in the footer. The screens follow. The hero and the closing band are dark in both themes, so everyone meets Fartlek in the theme it looks best in.
- **The formulas and studies moved to `/fartlek/formler`**, unchanged. The page links there as "Så räknar vi".
- **"Läs mer" replaces "Öppna appen"** on the Fartlek card on the portfolio front page (an app with a `page` gets "Testa demon" plus "Läs mer"); the other apps keep "Öppna {name}".
- **Contact is a link to GitHub** for source and questions. No email, and no name outside the reviews: the repo is public ([public repo](open-source.md)).

## Reasons

- The first version (2026-11) also rendered live components, and still went stale. It imported some, but had copies of the cards Fartlek writes inline and of Fartlek's colour tokens, and those copies fell behind. Whole pages with Fartlek's own stylesheet leave nothing to copy.
- The phones looked squished because the components were laid out for the visitor's window and then squeezed into a frame. In an iframe Fartlek's breakpoints see the device's own width, so a phone gets the phone layout and a window the desktop one.
- Screenshots would need redoing for every change, in two themes and two languages.
- What it costs: the frames load Fartlek's client (about 370 kB compressed, once for all of them), only when they come near the screen, and phones show half as many. A recording can go out of step with the API; then a screen is empty and the console names the address.

## Three questions

1. **It teaches:** the page prints the prediction's three models and their numbers, and links to every formula.
2. **Ignoring it costs nothing:** it says that a suggestion changes nothing until it is saved, and shows one with "Behåll lugnt" already chosen.
3. **Works for a runner who never touches it:** no account is needed to read, try the demo or use the calculators.

## Passed over

- Making dark the default for the whole page: the system's setting is the visitor's own choice, and the dark hero does the selling.
- Pressable screens: they would catch the scroll on a phone, and the demo is one press away.
- The four pillars and "Vem är Fartlek för?" as sections of their own. The FAQ says who it is not for yet; see [who Fartlek is for](fartlek-audience.md).

## Open

- The mock also has a page about the road to race day, a formulas page with sliders and a calculators page. Not built.
