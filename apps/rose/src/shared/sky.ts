/** The twelve signs of the zodiac and twelve other constellations, as they stand in the sky: where each star is and how bright. Made by tools/sky.py. */
import { circle, polyline, rect, soft, type Box, type Mark, type Point } from "./draw";
import { splatterCover, unevenAt, type Painting } from "./paint";
import { contrast, light, mix, readable } from "./palettes";
import { groundAt } from "./night";
import type { Words } from "./print";
import others from "./figures.json";
import data from "./signs.json";
import { textMark, textWidth, type Glyphs, type TextStyle } from "./text";

/** Degrees along and above the sky's equator, and magnitude: the lower, the brighter. */
export type Star = readonly [number, number, number];
export type SignId = "vaduren" | "oxen" | "tvillingarna" | "kraftan" | "lejonet" | "jungfrun" | "vagen" | "skorpionen" | "skytten" | "stenbocken" | "vattumannen" | "fiskarna";
export type FigureId = "karlavagnen" | "orion" | "cassiopeja" | "lillabjornen" | "orionsbalte" | "svanen" | "storabjornen" | "plejaderna" | "lyran" | "pegasus" | "ornen" | "draken";
export type SkyId = SignId | FigureId;
export interface Sign { id: SkyId; brightest: string; stars: readonly Star[]; lines: readonly (readonly number[])[] }
export const SIGNS = data as unknown as readonly Sign[];
/** The best known first. */
export const FIGURES = others as unknown as readonly Sign[];
export const signOf = (id: string | undefined) => [...FIGURES, ...SIGNS].find((s) => s.id === id);
export const isFigure = (sign: Sign) => FIGURES.includes(sign);

/** `drawn` has lines between the stars, `stars` hasn't, `sun` stands in the sun and `trails` leave a line behind as the sky turns. */
export type Look = "drawn" | "stars" | "sun" | "trails";
/** `full` is colour all the way out; the others are those of a photo. */
export type SkyEdge = "full" | "straight" | "faded" | "splatter";
/** The sun is a shape of its own, and trails go on to where the colour ends. */
export const EDGES_OF: Record<Look, readonly SkyEdge[]> = { drawn: ["full", "straight", "faded", "splatter"], stars: ["full", "straight", "faded", "splatter"], trails: ["full", "straight"], sun: ["full"] };

export const GROUNDS = [{ id: "vit", hex: "#ffffff" }, { id: "sand", hex: "#e6dac6" }, { id: "terrakotta", hex: "#a4492f" }, { id: "salvia", hex: "#8c9a80" }, { id: "midnatt", hex: "#1f2c3d" }, { id: "ockra", hex: "#c9923f" }] as const;
export type GroundId = (typeof GROUNDS)[number]["id"];
/** One of ours, or six figures of a colour. */
export const groundOf = (asked: string | null): { id: GroundId | null; hex: string } => GROUNDS.find((g) => g.id === asked) ?? (asked && /^[0-9a-f]{6}$/.test(asked) ? { id: null, hex: `#${asked}` } : GROUNDS[1]);

const CREAM = "#fffaf0", COAL = "#1d1a18";
/** Nearly white or nearly black with a little of the colour in it, whichever can be seen best on it. */
export function inkOn(ground: string): string {
  const to = contrast(ground, CREAM) > contrast(ground, COAL) ? CREAM : COAL;
  for (let t = 0.86; t < 1; t += 0.03) { const ink = mix(ground, to, t); if (contrast(ink, ground) >= 4.5) return ink; }
  return to === CREAM ? "#ffffff" : "#000000";
}

// ---------- the page ----------
export interface SkyPage { w: number; h: number; /** Where a sign stands and the room it has, on full colour and on less. */ mid: Point; full: Point; less: Point; straight: Box; loose: Box; margin: number; title: number; /** Where all twelve stand, when that isn't the whole page. */ board?: { y0: number; y1: number } }
export const SKY_STANDING: SkyPage = { w: 50, h: 70, mid: [25, 28.5], full: [12.6, 16], less: [10, 13], straight: { x0: 5, y0: 5, x1: 45, y1: 55 }, loose: { x0: 2, y0: 1.5, x1: 48, y1: 57 }, margin: 5, title: 63.4 };
export const SKY_LYING: SkyPage = { w: 70, h: 50, mid: [35, 21.4], full: [18, 13.6], less: [14.5, 10.6], straight: { x0: 5, y0: 4.4, x1: 65, y1: 41 }, loose: { x0: 2, y0: 1.2, x1: 68, y1: 41.8 }, margin: 5, title: 45.4 };

const RAD = Math.PI / 180;
const smooth = (v: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
type Three = readonly [number, number, number];
const vector = (a: number, d: number): Three => [Math.cos(d * RAD) * Math.cos(a * RAD), Math.cos(d * RAD) * Math.sin(a * RAD), Math.sin(d * RAD)];
export interface Placed { sign: Sign; stars: Point[]; to: (a: number, d: number) => Point; /** Whether that part of the sky is in front. */ front: (a: number, d: number) => boolean }
/** A sign as large as its room allows, north up and east to the left, as one sees it from the ground. */
export function placed(sign: Sign, mid: Point, room: Point): Placed {
  const sum = sign.stars.map(([a, d]) => vector(a, d)).reduce((p, q) => [p[0] + q[0], p[1] + q[1], p[2] + q[2]]), a0 = Math.atan2(sum[1], sum[0]), d0 = Math.atan2(sum[2], Math.hypot(sum[0], sum[1])), middle = vector(a0 / RAD, d0 / RAD);
  const flat = (a: number, d: number): Point => {
    const turn = a * RAD - a0, up = d * RAD, k = 2 / (1 + Math.sin(d0) * Math.sin(up) + Math.cos(d0) * Math.cos(up) * Math.cos(turn));
    return [-k * Math.cos(up) * Math.sin(turn), -k * (Math.cos(d0) * Math.sin(up) - Math.sin(d0) * Math.cos(up) * Math.cos(turn))];
  };
  const all = sign.stars.map(([a, d]) => flat(a, d)), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min((room[0] * 2) / (x1 - x0), (room[1] * 2) / (y1 - y0)), to = (a: number, d: number): Point => { const [x, y] = flat(a, d); return [mid[0] + (x - (x0 + x1) / 2) * k, mid[1] + (y - (y0 + y1) / 2) * k]; };
  return { sign, stars: sign.stars.map(([a, d]) => to(a, d)), to, front: (a, d) => vector(a, d).reduce((s, v, i) => s + v * middle[i], 0) > 0.3 };
}

const shine = (magnitude: number, by: number) => 10 ** (-by * (Math.max(magnitude, 0.5) - 1));
/** The stars, and the lines between them, which end a little before they get there. */
export function signMarks({ sign, stars }: Placed, ink: string, look: Look, big = 1): Mark[] {
  const alone = look === "stars", dots = stars.map((p, i): Mark => ({ path: circle(p[0], p[1], (alone ? 0.95 * shine(sign.stars[i][2], 0.2) : 0.62 * shine(sign.stars[i][2], 0.17)) * big), fill: ink }));
  if (alone) return dots;
  const lines = sign.lines.flatMap((way) => way.slice(1).map((to, i) => {
    const [ax, ay] = stars[way[i]], [bx, by] = stars[to], long = Math.hypot(bx - ax, by - ay), t = Math.min(1.1 * big, long * 0.3) / long;
    return polyline([[ax + (bx - ax) * t, ay + (by - ay) * t], [bx - (bx - ax) * t, by - (by - ay) * t]]);
  }));
  return [{ path: lines.flat(), stroke: ink, width: 0.09 * big }, ...dots];
}

// ---------- the sky around it ----------
/** Where the stars around a sign can be: on colour that goes all the way out, or has straight edges. The others end in white paper, where they wouldn't be seen. */
export const SKY_EDGES: readonly SkyEdge[] = ["full", "straight"];
/** How much larger the stars of a sign are when there are others around them. */
export const STANDS_OUT = 1.3;
/** The faint ones too have to stand out from those around. */
export const standsOut = (at: Placed): Placed => ({ ...at, sign: { ...at.sign, stars: at.sign.stars.map(([a, d, m]) => [a, d, Math.min(m, 2.9)] as const) } });
const awayFrom = ([x, y]: Point, [ax, ay]: Point, [bx, by]: Point) => { const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - dx * t, y - ay - dy * t); };
/** The brightest of the real stars around a sign, each in its place, with some air between them. They are always smaller and fainter than those of the sign, for otherwise Sirius would outshine Orion. */
export function fieldOf(at: Placed, sky: readonly Star[], page: SkyPage, edge: SkyEdge, ink: string): Mark[] {
  const all = edge === "straight" ? page.straight : { x0: 0, y0: 0, x1: page.w, y1: page.title - 3.7 }, box = { x0: all.x0 + 1.8, y0: all.y0 + 1.8, x1: all.x1 - 1.8, y1: all.y1 - 1.8 }, most = Math.round((box.x1 - box.x0) * (box.y1 - box.y0) * 0.046), lines = keepOf(at), put: Point[] = [];
  for (const [a, d] of [...sky].sort((p, q) => p[2] - q[2])) {
    if (put.length >= most) break;
    if (!at.front(a, d)) continue;
    const p = at.to(a, d), near = (q: Point, by: number) => Math.hypot(p[0] - q[0], p[1] - q[1]) < by;
    if (p[0] < box.x0 || p[0] > box.x1 || p[1] < box.y0 || p[1] > box.y1 || at.stars.some((q) => near(q, 1.8)) || put.some((q) => near(q, 1.7)) || lines.some(([q, r]) => awayFrom(p, q, r) < 1.3)) continue;
    put.push(p);
  }
  return put.map(([x, y], i): Mark => {
    const t = Math.sqrt(i / Math.max(1, put.length - 1)), low = edge === "straight" ? 1 : 1 - 0.75 * smooth(y, page.title - 14, page.title - 5);
    return { path: circle(x, y, 0.32 - 0.21 * t), fill: ink, alpha: Math.round((0.65 - 0.27 * t) * low * 100) / 100 };
  });
}

/** How far the sky turns in a little less than an hour, in degrees. */
const TURN = 13;
/** What every star drew behind it on its way west: those of the sign in the colour that stands out. */
export function trailsOf(at: Placed, sky: readonly Star[], page: SkyPage, edge: SkyEdge, ink: string, strong: string): Mark[] {
  const clip = edge === "straight" ? page.straight : undefined, low = clip ? Infinity : page.title - 5.5, marks: Mark[] = [];
  const draw = ([a, d]: Star, stroke: string, width: number, alpha: number) => {
    const points = Array.from({ length: 9 }, (_, i) => at.to(a + (TURN * i) / 8, d));
    // They grow fainter towards the words, and those outside the page are left out.
    const share = Math.round(alpha * Math.min(1, Math.max(0, (low - Math.max(...points.map((p) => p[1]))) / 7)) * 20) / 20;
    if (share <= 0 || !points.some(([px, py]) => px > -1 && px < page.w + 1 && py > -1 && py < page.h + 1) || Math.abs(points[4][0]) > page.w * 3) return;
    marks.push({ path: soft(points, false), stroke, width, alpha: share, ...(clip && { clip }) });
  };
  for (const s of sky) if (Math.abs(s[1]) < 86 && at.front(s[0], s[1])) draw(s, ink, Math.max(0.03, 0.12 - 0.017 * s[2]), Math.max(0.2, 0.62 - 0.07 * s[2]));
  for (const s of at.sign.stars) draw(s, strong, Math.max(0.09, 0.26 - 0.04 * s[2]), 0.95);
  return marks;
}
/** A colour that stands out from the ground, for the trails of the sign. */
export const strongOn = (ground: string) => ["#b4582f", "#efb86a", "#f3d9b0", COAL].find((c) => contrast(c, ground) >= 3) ?? inkOn(ground);

// ---------- the ground ----------
export interface Ground { /** Drawn under everything. */ marks: Mark[]; /** What the sign is written with, and the words. */ ink: string; words: string; quiet: string; /** The colour goes all the way out. */ full: boolean; /** The colour itself, and the paper around it when that is dark. */ hex: string; paper?: string }
/** The colour, as shapes; what is faded or splattered is painted instead, by `wash`. */
export function groundFor(hex: string, look: Look, edge: SkyEdge, page: SkyPage, night = false): Ground {
  if (night) return darkFor(hex, look, edge, page);
  const out = { x0: -2, y0: -2, x1: page.w + 2, y1: page.h + 2 }, all = (fill: string): Mark[] => (fill === "#ffffff" ? [] : [{ path: rect(out), fill }]), ink = inkOn(hex);
  if (look === "sun") {
    // A light sun needs a darker sky.
    const sky = light(hex) > 0.85 ? "#e6dac6" : mix(hex, CREAM, 0.86), words = readable(mix(hex, COAL, 0.7), 9);
    return { marks: [...all(sky), { path: circle(page.mid[0], page.mid[1], sunSize(page)), fill: hex }], ink, words, quiet: mix(words, sky, 0.25), full: true, hex };
  }
  if (edge === "full") return { marks: all(hex), ink, words: ink, quiet: ink, full: true, hex };
  const words = readable(mix(hex, COAL, 0.7), 9);
  return { marks: edge === "straight" && hex !== "#ffffff" ? [{ path: rect(page.straight), fill: hex }] : [], ink, words, quiet: words, full: false, hex };
}
/** The dark mode of a background: every colour in a deep shade of its own, and light stars. */
function darkFor(asked: string, look: Look, edge: SkyEdge, page: SkyPage): Ground {
  const { full, patch, paper } = groundAt(asked), whole = look !== "sun" && edge === "full", hex = whole ? full : patch, words = mix(asked, CREAM, 0.86), out = rect({ x0: -2, y0: -2, x1: page.w + 2, y1: page.h + 2 });
  const marks: Mark[] = whole ? [{ path: out, fill: full }] : look === "sun" ? [{ path: out, fill: paper }, { path: circle(page.mid[0], page.mid[1], sunSize(page)), fill: patch }] : edge === "straight" ? [{ path: rect(page.straight), fill: patch }] : [];
  return { marks, ink: whole ? words : mix(asked, CREAM, 0.92), words, quiet: words, full: whole || look === "sun", hex, paper: whole ? full : paper };
}
export const sunSize = (page: SkyPage) => Math.min(page.w, page.h) * 0.345;
/** The room of a sign: what is left by the edge, or by the sun. */
export const roomOf = (page: SkyPage, look: Look, edge: SkyEdge): Point => { if (look !== "sun") return edge === "full" ? page.full : page.less; const r = sunSize(page) * 0.62; return [r, r]; };

export interface Wash { hex: string; /** What it lands on, when that isn't white. */ paper?: string; edge: "faded" | "splatter"; page: SkyPage; seed: number; perCm: number; /** The lines of the sign, which always lie on colour. */ keep: readonly (readonly [Point, Point])[] }
/** Colour that fades out into the paper, or lands where it wants to but always under the sign. */
export function wash({ hex, edge, page, seed, perCm, keep, paper = "#ffffff" }: Wash): Painting {
  const width = Math.round(page.w * perCm), height = Math.round(page.h * perCm), data = new Uint8ClampedArray(width * height * 4).fill(255), [rgb, under] = [hex, paper].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  if (paper !== "#ffffff") for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = under[c];
  const { x0, y0, x1, y1 } = page.loose, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = x1 - x0, h = y1 - y0, wide = w / 40, high = h / 48, shift = (seed * 7.3) % 50, cover = edge === "splatter" ? splatterCover(seed) : null;
  const off = (x: number, y: number) => {
    let best = Infinity;
    for (const [[ax, ay], [bx, by]] of keep) { const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), ox = x - ax - dx * t, oy = y - ay - dy * t; best = Math.min(best, ox * ox + oy * oy); }
    return Math.sqrt(best);
  };
  for (let j = Math.floor(y0 * perCm); j < Math.min(height, y1 * perCm); j++) for (let i = Math.floor(x0 * perCm); i < Math.min(width, x1 * perCm); i++) {
    const x = (i + 0.5) / perCm, y = (j + 0.5) / perCm, rim = Math.min(x - x0, x1 - x, y - y0, y1 - y), fine = unevenAt("ragged", x + shift, y);
    let share: number;
    if (cover) {
      const much = cover((x - cx) / wide + 24.6, (y - cy) / high + 26), near = 2.5 - off(x, y) + unevenAt("drift", x + shift, y + shift) * 0.75 + fine * 0.15;
      const landed = smooth(much, 0.12, 0.62) * (0.62 + 0.38 * smooth(Math.max(much, 0.35), 0.55, 0.95)), under = smooth(near, -0.06, 0.14) * Math.min(0.97, 0.86 + 0.04 * unevenAt("weave", x, y));
      share = (1 - (1 - landed) * (1 - under)) * smooth(rim + fine * 0.1, 0.55, 0.95);
    } else {
      const r = (Math.abs((x - cx) / (w / 2)) ** 2.7 + Math.abs((y - cy) / (h / 2)) ** 2.7) ** (1 / 2.7);
      share = smooth(Math.min((1 - r) * Math.min(w, h) * 0.5, rim * 1.6) + unevenAt("drift", x + shift, y) * 0.8 * smooth(rim, 0, 3) + fine * 0.1, 0.4, 10);
    }
    if (share <= 0) continue;
    const o = (j * width + i) * 4, cloth = unevenAt("weave", x, y) * 2.5;
    for (let c = 0; c < 3; c++) data[o + c] = under[c] + (rgb[c] + cloth - under[c]) * share;
  }
  return { width, height, data };
}
export const keepOf = ({ sign, stars }: Placed) => sign.lines.flatMap((way) => way.slice(1).map((to, i) => [stars[way[i]], stars[to]] as const));

// ---------- the words ----------
/** The title, a row under it, and one's own across from the title. */
export function skyWords(glyphs: Glyphs, words: Words, page: SkyPage, ground: Pick<Ground, "words" | "quiet">, down = page.title): Mark[] {
  const marks: Mark[] = [], room = page.w - page.margin * 2, put = (text: string, style: TextStyle, x: number, y: number, anchor: "start" | "end", most: number, fill: string) => {
    if (!text.trim()) return 0;
    const wide = textWidth(glyphs, text.trim(), style), size = style.size * Math.min(1, most / wide);
    marks.push(textMark(glyphs, text.trim(), { ...style, size, x, y, anchor, fill }));
    return Math.min(wide, most);
  };
  // Both rows can be long, and then they share the line.
  const own: TextStyle = { size: 1.55, face: "italic" }, asks = words.own.trim() ? textWidth(glyphs, words.own.trim(), own) + 1.5 : 0, title = put(words.title, { size: 3, face: "serif" }, page.margin, down, "start", Math.max(room * 0.55, room - asks), ground.words);
  put(words.own, own, page.w - page.margin, down, "end", title ? room - title - 1.5 : room, ground.words);
  put(words.under, { size: 1.15, face: "sans" }, page.margin, down + 2.2, "start", room, ground.quiet);
  return marks;
}

/** Twelve on one page, each with its name; they stand closer when there are words below them. */
export function boardOf(glyphs: Glyphs, page: SkyPage, ink: string, look: Look, named: ((id: SkyId) => string) | null, worded: boolean, group: readonly Sign[] = SIGNS): Mark[] {
  const across = page.w > page.h ? 4 : 3, down = 12 / across, x = page.w > page.h ? 5 : 4.5, top = page.board?.y0 ?? (page.w > page.h ? 3 : 4.2), wide = (page.w - x * 2) / across, high = ((worded ? page.title - 4.2 : (page.board?.y1 ?? page.h - top)) - top) / down, style: TextStyle = { size: 1.25, face: "serif" };
  return group.flatMap((sign, i) => {
    const cx = x + ((i % across) + 0.5) * wide, y = top + Math.floor(i / across) * high, tall = high - (named ? 4 : 2), at = placed(sign, [cx, y + 1 + tall / 2], [Math.min(4.3, wide / 2 - 1.4), Math.min(4.3, tall / 2)]);
    const name = named?.(sign.id), marks = signMarks(at, ink, look, 0.55);
    return name ? [...marks, textMark(glyphs, name, { ...style, x: cx - textWidth(glyphs, name, style) / 2, y: y + high - 1.1, anchor: "start", fill: ink })] : marks;
  });
}
