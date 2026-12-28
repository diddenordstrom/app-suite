import type { Mark } from "@/shared/draw";
import { DPI, dotsOf, svgFile, tiffHead, withDpi, type Format } from "@/shared/files";
import type { Painting } from "@/shared/paint";
import { alphas, pdfContent, pdfFile } from "@/shared/pdf";
import { downOf, PAPER, PHONE, SCREEN } from "@/shared/phone";
import { PAGE, type SizeId } from "@/shared/print";
import { zipOf } from "@/shared/zip";
import { ink } from "./ink";
import type { Piece } from "./kit";

export interface MadeFile { url: string; name: string; /** For a phone: the pictures themselves, to be put among its others. */ pictures?: File[] }
type Size<Id> = { id: Id; w: number; h: number };
type Print = Order & { size: Size<SizeId> };
export interface Order { marks: readonly Mark[]; painting: Painting; /** Nothing is painted, so there is no picture to put under the lines. */ bare: boolean; size: Size<SizeId | typeof PHONE.id>; title: string; name: string; /** What it is laid out on, when that isn't an upright 50 × 70. */ page?: { w: number; h: number }; /** The dark paper of a background, which the painting then has with it. */ paper?: string; /** Colour all the way out: the PDF has a little more of it than the page, in centimetres. */ bleed?: number }

const slug = (s: string) => s.toLowerCase().replace(/ø/g, "o").replace(/æ/g, "ae").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tavla";

function canvasOf(width: number, height: number) {
  const canvas = Object.assign(document.createElement("canvas"), { width, height }), c = canvas.getContext("2d", { willReadFrequently: true });
  if (!c) throw new Error("no canvas");
  // Gives the memory back at once; a phone may need it.
  return { canvas, c, free: () => { canvas.width = canvas.height = 0; } };
}
function pictureOf({ width, height, data }: Painting) {
  const it = canvasOf(width, height);
  it.c.putImageData(new ImageData(data, width, height), 0, 0);
  return it;
}
async function jpegOf(canvas: HTMLCanvasElement, quality: number) {
  const file = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
  if (!file || file.type !== "image/jpeg") throw new Error("the picture couldn't be saved");
  return new Uint8Array(await file.arrayBuffer());
}

/** The part of the whole print that begins `top` dots down. */
function part(c: CanvasRenderingContext2D, print: Print, picture: HTMLCanvasElement, wide: number, high: number, top: number, rows: number) {
  const page = print.page ?? PAGE, k = Math.min(wide / page.w, high / page.h), dx = (wide - page.w * k) / 2, dy = (high - page.h * k) / 2 - top;
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, wide, rows);
  c.save();
  c.translate(dx, dy);
  c.imageSmoothingQuality = "high";
  if (!print.bare) c.drawImage(picture, 0, 0, page.w * k, page.h * k);
  ink(c, print.marks, k);
  c.restore();
}

/** More dots than this in one canvas and an older iPhone draws nothing, without a word. */
const SAFE = 16_700_000;
async function jpg(print: Print, picture: HTMLCanvasElement): Promise<Blob> {
  const { size } = print, full: number = DPI[size.id];
  for (const dpi of [full, Math.min(full, Math.floor(Math.sqrt(SAFE / ((size.w * size.h) / 2.54 ** 2))))]) {
    const wide = dotsOf(size.w, dpi), high = dotsOf(size.h, dpi), { canvas, c, free } = canvasOf(wide, high);
    try {
      part(c, print, picture, wide, high, 0, high);
      // White paper all the way down in the corner says that the canvas held.
      if (c.getImageData(wide - 1, high - 1, 1, 1).data[3] === 255) return new Blob([withDpi(await jpegOf(canvas, 0.95), dpi) as BlobPart], { type: "image/jpeg" });
    } catch (e) { if (dpi !== full) throw e; } finally { free(); }
  }
  throw new Error("the picture is too large here");
}

/** Made a strip at a time, so that the whole never has to fit in one canvas. */
async function tiff(print: Print, picture: HTMLCanvasElement): Promise<Blob> {
  const { size } = print, dpi = DPI[size.id], wide = dotsOf(size.w, dpi), high = dotsOf(size.h, dpi), rows = 512, parts: Blob[] = [new Blob([tiffHead(wide, high, rows, dpi) as BlobPart])];
  const { c, free } = canvasOf(wide, rows);
  try {
    for (let top = 0; top < high; top += rows) {
      const here = Math.min(rows, high - top);
      part(c, print, picture, wide, high, top, rows);
      const dots = c.getImageData(0, 0, wide, here).data, out = new Uint8Array(wide * here * 3);
      for (let i = 0, o = 0; i < dots.length; i += 4) { out[o++] = dots[i]; out[o++] = dots[i + 1]; out[o++] = dots[i + 2]; }
      parts.push(new Blob([out]));
      // Lets the page breathe between strips.
      await new Promise((r) => setTimeout(r));
    }
  } finally { free(); }
  return new Blob(parts, { type: "image/tiff" });
}

async function pdf({ marks, painting, size, title, bare, bleed, page = PAGE }: Print, picture: HTMLCanvasElement): Promise<Blob> {
  const jpeg = bare ? null : await jpegOf(picture, 0.93), content = pdfContent(marks, page, size, !bare);
  const packed = new Uint8Array(await new Response(new Blob([content]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  return new Blob([pdfFile(packed, size, `${title} – Röse`, alphas(marks), jpeg && { data: jpeg, width: painting.width, height: painting.height }, bleed) as BlobPart], { type: "application/pdf" });
}

async function svg({ marks, size, title, bare, page = PAGE }: Print, picture: HTMLCanvasElement): Promise<Blob> {
  return new Blob([svgFile(marks, page, size, `${title} – Röse`, bare ? null : picture.toDataURL("image/jpeg", 0.93))], { type: "image/svg+xml" });
}

/** As large as the screens it is for, on paper that doesn't glare. */
async function wallpaper({ marks, painting, bare, page = PAGE, name, paper }: Order, picture: HTMLCanvasElement | null): Promise<File> {
  const { canvas, c, free } = canvasOf(PHONE.dots, SCREEN.high), k = PHONE.dots / SCREEN.w;
  try {
    c.fillStyle = paper ?? PAPER;
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.translate(0, downOf(page) * k);
    c.imageSmoothingQuality = "high";
    if (!paper) c.globalCompositeOperation = "multiply";
    if (!bare && picture) c.drawImage(picture, 0, 0, painting.width, painting.height, 0, 0, page.w * k, page.h * k);
    c.globalCompositeOperation = "source-over";
    ink(c, marks, k);
    return new File([(await jpegOf(canvas, 0.95)) as BlobPart], `rose-${slug(name)}-${PHONE.id}${paper ? "-morkt" : ""}.jpg`, { type: "image/jpeg" });
  } finally { free(); }
}

const onPaper = (order: Order): order is Print => order.size.id !== PHONE.id;
export async function makeFile(format: Format, print: Order): Promise<MadeFile> {
  const { canvas, free } = pictureOf(print.painting);
  try {
    if (!onPaper(print)) {
      const picture = await wallpaper(print, canvas);
      return { url: URL.createObjectURL(picture), name: picture.name, pictures: [picture] };
    }
    const file = await { pdf, jpg, tiff, svg }[format](print, canvas);
    return { url: URL.createObjectURL(file), name: `rose-${slug(print.name)}-${print.size.id}.${format}` };
  } finally { free(); }
}

/** Every background of a kit, one after another so that a phone can hold them, and all of them in one file. */
export async function makeKit(name: string, pieces: readonly Piece[], onDone: (count: number) => void): Promise<MadeFile> {
  const pictures: File[] = [];
  for (const piece of pieces) {
    const { page, marks, painting, paper } = await piece.make(PHONE.dots / PAGE.w), paint = painting && pictureOf(painting);
    try {
      pictures.push(await wallpaper({ marks, painting: painting ?? { width: 1, height: 1, data: new Uint8ClampedArray(4) }, bare: !paint, page, paper, name: piece.name, title: piece.name, size: PHONE }, paint?.canvas ?? null));
    } finally { paint?.free(); }
    onDone(pictures.length);
  }
  const zip = zipOf(await Promise.all(pictures.map(async (p) => ({ name: p.name, data: new Uint8Array(await p.arrayBuffer()) }))));
  return { url: URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" })), name: `rose-${slug(name)}.zip`, pictures };
}

/** Whether pictures can go straight to where a phone keeps its others; a download would end up among files there. */
export const canHand = (file: MadeFile) => !!file.pictures && matchMedia("(pointer: coarse)").matches && !!navigator.canShare?.({ files: file.pictures });

export function save(file: MadeFile) {
  const a = document.createElement("a");
  a.href = file.url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
}
