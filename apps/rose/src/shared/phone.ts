/** A print as the background of a phone: the same picture, further down on a tall screen, with room for the clock above it. */
import { PAGE } from "./print";
import type { SkyPage } from "./sky";

/** What is chosen instead of a paper; laid out on the same page as the others. */
export const PHONE = { id: "mobil", ...PAGE, dots: 1440 } as const;
/** As tall as the tallest phones, which others cut a little from; `down` is where the page begins, in centimetres of it. */
export const SCREEN = { w: PAGE.w, h: (PAGE.w * 3120) / PHONE.dots, high: 3120, down: 29 };
/** White glares on a screen, so there the paper is as warm as it is on the site. */
export const PAPER = "#fbf9f5";
/** The colour behind a star sign, and its trails, fill the screen, so it has a page of its own. */
export const SKY_PHONE: SkyPage = { w: SCREEN.w, h: SCREEN.h, mid: [25, 57.5], full: [14.5, 18.5], less: [11, 14.5], straight: { x0: 5, y0: 33, x1: 45, y1: 83 }, loose: { x0: 2, y0: 30, x1: 48, y1: 85.5 }, margin: 5, title: 91.5, board: { y0: 30, y1: 94 } };
/** Where a page lies on the screen: one that is as tall as the screen fills it. */
export const downOf = (page: { h: number }) => (page.h > PAGE.h ? 0 : SCREEN.down);
