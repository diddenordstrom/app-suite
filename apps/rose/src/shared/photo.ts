/** A photo as a print: cut straight, faded out into the paper or seen through a splatter, in its own colours or mixed from a palette. */
import { splatterCover, unevenAt, type Painting } from "./paint";
import type { Palette } from "./palettes";
import type { Rows, SizeId } from "./print";

/** Those on the wall; `mid` is the middle of the crop, in shares of the photo, and `standard` the number of its splatter. */
export interface Hung { id: "dass"; width: number; height: number; mid: readonly [number, number]; standard: number; /** The largest size it is sharp in, which is where one starts. */ size: SizeId }
export const PHOTOS: readonly Hung[] = [{ id: "dass", width: 2016, height: 1512, mid: [0.465, 0.5], standard: 9, size: "21x30" }];

export type Edge = "straight" | "faded" | "splatter";
export interface Box { x: number; y: number; w: number; h: number }
export interface Sheet { page: { w: number; h: number }; /** Where the photo goes, in centimetres: cut straight, and with loose edges. */ straight: Box; loose: Box; rows: Rows }
export const UPRIGHT: Sheet = { page: { w: 50, h: 70 }, straight: { x: 5, y: 5, w: 40, h: 50 }, loose: { x: 2, y: 1.5, w: 46, h: 55.5 }, rows: { right: 45, title: 61, size: 3.2, under: 63.4, foot: 67.4 } };
export const LYING: Sheet = { page: { w: 70, h: 50 }, straight: { x: 5, y: 4.4, w: 60, h: 36.6 }, loose: { x: 2, y: 1.2, w: 66, h: 40.6 }, rows: { right: 65, title: 44.6, size: 2.7, under: 46.7, foot: 48.7 } };
export const boxOf = (sheet: Sheet, edge: Edge) => (edge === "straight" ? sheet.straight : sheet.loose);

/** What of a photo is seen: its middle in shares of it, and how much closer than all that fits. */
export interface Crop { x: number; y: number; zoom: number }
export const CLOSEST = 5;
/** The part of the photo that fills the box, in its own dots, and the crop moved so that it stays inside. */
export function cutOf(photo: { width: number; height: number }, box: Box, crop: Crop): Box & { crop: Crop } {
  const zoom = Math.min(CLOSEST, Math.max(1, crop.zoom)), k = Math.min(photo.width / box.w, photo.height / box.h) / zoom, w = box.w * k, h = box.h * k;
  const x = Math.min(photo.width - w, Math.max(0, crop.x * photo.width - w / 2)), y = Math.min(photo.height - h, Math.max(0, crop.y * photo.height - h / 2));
  return { x, y, w, h, crop: { x: (x + w / 2) / photo.width, y: (y + h / 2) / photo.height, zoom } };
}
/** Dots of the photo to an inch of paper; `wide` is how wide the paper is. */
export const sharpness = (cut: Box, box: Box, page: { w: number }, wide: number) => (cut.w / box.w) * (page.w / wide) * 2.54;
/** Under this a print looks soft from where one stands. */
export const SOFT = 100;

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const BLACK: Rgb = [0, 0, 0], WHITE: Rgb = [255, 255, 255];
/** 256 steps from the darkest to the lightest, by way of the colours at their places. */
function ramp(stops: readonly [number, Rgb][]): Float32Array {
  const out = new Float32Array(256 * 3);
  for (let i = 0, k = 0; i < 256; i++) {
    const t = i / 255;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    out.set(mix(stops[k][1], stops[k + 1][1], (t - stops[k][0]) / (stops[k + 1][0] - stops[k][0])), i * 3);
  }
  return out;
}

/** Every tone mixed from the palette's paints; what is pink or red gets the colour of its trail. Changes the dots it is given. */
export function mixed({ data }: Painting, palette: Palette): void {
  // Red says the most, which makes a blue sky deep and lets the clouds stand out.
  const tone = (i: number) => data[i] * 0.5 + data[i + 1] * 0.4 + data[i + 2] * 0.1, count = new Uint32Array(256), n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) count[Math.floor(tone(i))]++;
  const share = (part: number) => { let sum = 0; for (let v = 0; v < 256; v++) { sum += count[v]; if (sum >= n * part) return v; } return 255; };
  const low = share(0.01), high = Math.max(share(0.99), low + 24);
  const [p0, , p2, p3] = palette.paints.map(rgb), trail = rgb(palette.trail);
  const paints = ramp([[0, mix(p3, BLACK, 0.22)], [0.2, mix(p3, p2, 0.3)], [0.5, mix(p2, WHITE, 0.08)], [0.78, p0], [1, mix(p0, WHITE, 0.78)]]);
  const accent = palette.bare ? null : ramp([[0, mix(trail, BLACK, 0.4)], [0.45, trail], [1, mix(trail, WHITE, 0.6)]]);
  for (let i = 0; i < data.length; i += 4) {
    const t = Math.round(Math.min(1, Math.max(0, (tone(i) - low) / (high - low))) ** 0.92 * 255) * 3;
    const strong = accent ? Math.min(1, Math.max(0, (Math.min(data[i] - data[i + 1], data[i + 2] - data[i + 1] + 12) - 10) / 28)) : 0;
    for (let c = 0; c < 3; c++) data[i + c] = strong ? paints[t + c] * (1 - strong) + accent![t + c] * strong : paints[t + c];
  }
}

const smooth = (v: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export interface Work { sheet: Sheet; edge: Edge; /** Null for the photo's own colours. */ palette: Palette | null; seed: number; perCm: number; /** What it lies on, when that isn't white. */ paper?: string }
/** The whole page with the photo on it. `cut` is what fills its box, `perCm` dots to a centimetre. */
export function develop(cut: Painting, { sheet, edge, palette, seed, perCm, paper = "#ffffff" }: Work): Painting {
  const { page } = sheet, box = boxOf(sheet, edge), width = Math.round(page.w * perCm), height = Math.round(page.h * perCm), data = new Uint8ClampedArray(width * height * 4).fill(255), under = rgb(paper);
  if (paper !== "#ffffff") for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = under[c];
  if (palette) mixed(cut, palette);
  const left = Math.round(box.x * perCm), top = Math.round(box.y * perCm), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const cover = edge === "splatter" ? splatterCover(seed) : null, wide = box.w / 37, high = box.h / 44, shift = (seed * 7.3) % 50;
  for (let j = 0; j < cut.height && j + top < height; j++) for (let i = 0; i < cut.width && i + left < width; i++) {
    const from = (j * cut.width + i) * 4, to = ((j + top) * width + i + left) * 4;
    let share = 1, cloth = 0;
    if (palette || edge !== "straight") {
      const x = (i + 0.5) / perCm + box.x, y = (j + 0.5) / perCm + box.y;
      if (palette) cloth = unevenAt("weave", x, y) * 3;
      if (edge !== "straight") {
        // How far in from the photo's own edge, where it has to have ended.
        const rim = Math.min(x - box.x, box.x + box.w - x, y - box.y, box.y + box.h - y);
        if (cover) {
          const much = cover((x - cx) / wide + 24.6, (y - cy) / high + 26);
          share = smooth(much, 0.12, 0.62) * (0.62 + 0.38 * smooth(Math.max(much, 0.35), 0.55, 0.95)) * smooth(rim + unevenAt("ragged", x, y) * 0.1, 0.55, 0.95);
        } else {
          const drift = unevenAt("drift", x + shift, y), fine = unevenAt("ragged", x, y) * 0.22, r = (Math.abs((x - cx) / (box.w / 2 + 0.4)) ** 3.2 + Math.abs((y - cy) / (box.h / 2)) ** 3.2) ** (1 / 3.2);
          share = smooth(Math.min((1 - r) * Math.min(box.w, box.h) * 0.5 + drift * 0.7, rim * 1.6 - 0.6) + fine, 0, 5.2);
        }
        if (share <= 0) continue;
      }
    }
    for (let c = 0; c < 3; c++) data[to + c] = under[c] + (cut.data[from + c] + cloth - under[c]) * share;
  }
  return { width, height, data };
}
