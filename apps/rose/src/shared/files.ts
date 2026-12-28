/** The files a print can be taken home as, besides PDF. */
import { CLOSE, CURVE, LINE, MOVE, type Mark, type Path } from "./draw";
import type { SizeId } from "./print";

export const FORMATS = ["pdf", "jpg", "tiff", "svg"] as const;
export type Format = (typeof FORMATS)[number];
export const formatOf = (id: string | null): Format => FORMATS.find((f) => f === id) ?? "pdf";

/** Dots to an inch in the files made of dots. A larger print is seen from further away; it also keeps a TIFF under 150 MB, which is all some print shops take. */
export const DPI: Record<SizeId, number> = { "21x30": 300, "50x70": 240, "70x100": 180 };
export const dotsOf = (cm: number, dpi: number) => Math.round((cm / 2.54) * dpi);

// ---------- SVG ----------
const n = (v: number) => String(Math.round(v * 1000) / 1000);
function trace(d: Path): string {
  let out = "";
  for (let i = 0; i < d.length;) {
    const op = d[i++];
    if (op === CLOSE) { out += "Z"; continue; }
    const count = op === CURVE ? 6 : 2;
    out += (op === MOVE ? "M" : op === LINE ? "L" : "C") + d.slice(i, i + count).map(n).join(" ");
    i += count;
  }
  return out;
}
const safe = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The print as shapes that can be changed one by one; `painting` is the address of the picture under them, when there is paint. */
export function svgFile(marks: readonly Mark[], page: { w: number; h: number }, size: { w: number; h: number }, title: string, painting: string | null): string {
  const clips = new Map<string, string>(), body: string[] = [];
  for (const m of marks) {
    if (!m.path.length) continue;
    let clip = "";
    if (m.clip) {
      const { x0, y0, x1, y1 } = m.clip, box = `x="${n(x0)}" y="${n(y0)}" width="${n(x1 - x0)}" height="${n(y1 - y0)}"`;
      if (!clips.has(box)) clips.set(box, `c${clips.size}`);
      clip = ` clip-path="url(#${clips.get(box)})"`;
    }
    body.push(`<path d="${trace(m.path)}" fill="${m.fill ?? "none"}"${m.stroke ? ` stroke="${m.stroke}" stroke-width="${n(m.width ?? 0.02)}"` : ""}${(m.alpha ?? 1) < 1 ? ` opacity="${n(m.alpha!)}"` : ""}${clip}/>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size.w}cm" height="${size.h}cm" viewBox="0 0 ${page.w} ${page.h}">
<title>${safe(title)}</title>
${clips.size ? `<defs>${[...clips].map(([box, id]) => `<clipPath id="${id}"><rect ${box}/></clipPath>`).join("")}</defs>\n` : ""}<rect x="${-page.w}" y="${-page.h}" width="${page.w * 3}" height="${page.h * 3}" fill="#ffffff"/>
${painting ? `<image href="${painting}" width="${page.w}" height="${page.h}"/>\n` : ""}<g stroke-linecap="round" stroke-linejoin="round">
${body.join("\n")}
</g>
</svg>
`;
}

// ---------- TIFF ----------
/** What stands before the dots in a TIFF without compression: 8 bits each of red, green and blue, in strips of `rows` lines. */
export function tiffHead(width: number, height: number, rows: number, dpi: number): Uint8Array {
  const strips = Math.ceil(height / rows), tags = 13, ifd = 8, after = ifd + 2 + tags * 12 + 4, resolution = after + 6, offsets = resolution + 8, counts = offsets + strips * 4, start = counts + strips * 4;
  const v = new DataView(new ArrayBuffer(start));
  v.setUint16(0, 0x4949, true);
  v.setUint16(2, 42, true);
  v.setUint32(4, ifd, true);
  v.setUint16(ifd, tags, true);
  let at = ifd + 2;
  const SHORT = 3, LONG = 4, RATIO = 5;
  const tag = (id: number, type: number, count: number, value: number) => {
    v.setUint16(at, id, true);
    v.setUint16(at + 2, type, true);
    v.setUint32(at + 4, count, true);
    if (type === SHORT && count === 1) v.setUint16(at + 8, value, true); else v.setUint32(at + 8, value, true);
    at += 12;
  };
  const size = (i: number) => Math.min(rows, height - i * rows) * width * 3;
  tag(256, LONG, 1, width);
  tag(257, LONG, 1, height);
  tag(258, SHORT, 3, after);
  tag(259, SHORT, 1, 1);
  tag(262, SHORT, 1, 2);
  // A single strip is written in the tag itself.
  tag(273, LONG, strips, strips === 1 ? start : offsets);
  tag(277, SHORT, 1, 3);
  tag(278, LONG, 1, rows);
  tag(279, LONG, strips, strips === 1 ? size(0) : counts);
  tag(282, RATIO, 1, resolution);
  tag(283, RATIO, 1, resolution);
  tag(284, SHORT, 1, 1);
  tag(296, SHORT, 1, 2);
  for (let i = 0; i < 3; i++) v.setUint16(after + i * 2, 8, true);
  v.setUint32(resolution, dpi, true);
  v.setUint32(resolution + 4, 1, true);
  for (let i = 0, from = start; i < strips; from += size(i), i++) { v.setUint32(offsets + i * 4, from, true); v.setUint32(counts + i * 4, size(i), true); }
  return new Uint8Array(v.buffer);
}

// ---------- JPEG ----------
/** A browser says nothing of a picture's size on paper, so it is written in afterwards. */
export function withDpi(jpeg: Uint8Array, dpi: number): Uint8Array {
  const jfif = jpeg[2] === 0xff && jpeg[3] === 0xe0 && jpeg[6] === 0x4a && jpeg[7] === 0x46;
  if (jfif) {
    const out = jpeg.slice();
    out.set([1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255], 13);
    return out;
  }
  const out = new Uint8Array(jpeg.length + 18);
  out.set([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255, 0, 0]);
  out.set(jpeg.subarray(2), 20);
  return out;
}
