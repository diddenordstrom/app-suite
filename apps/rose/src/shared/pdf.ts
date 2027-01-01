import { CLOSE, CURVE, LINE, MOVE, rect, type Mark, type Path } from "./draw";

const PT = 72 / 2.54;
const n = (v: number) => String(Math.round(v * 100) / 100);
const colour = (hex: string) => [1, 3, 5].map((i) => n(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");

/** A picture as JPEG, which PDF takes as it is. */
export interface Jpeg { data: Uint8Array; width: number; height: number }
/** How see-through a line is goes in steps of a hundredth, each with a name of its own. */
const seen = (m: Mark) => Math.round((m.alpha ?? 1) * 100);
export const alphas = (marks: readonly Mark[]) => [...new Set(marks.map(seen))].filter((a) => a < 100).sort((a, b) => a - b);

/** PDF's own words for a page: the painting at the bottom when there is one, and lines and shapes on top. No fonts are needed. */
export function pdfContent(marks: readonly Mark[], page: { w: number; h: number }, size: { w: number; h: number }, painted = false): string {
  const k = Math.min(size.w / page.w, size.h / page.h) * PT, dx = (size.w * PT - page.w * k) / 2, dy = (size.h * PT - page.h * k) / 2;
  const X = (x: number) => n(dx + x * k), Y = (y: number) => n(size.h * PT - dy - y * k);
  const trace = (d: Path) => {
    const out: string[] = [];
    for (let i = 0; i < d.length;) {
      const op = d[i++];
      if (op === CLOSE) { out.push("h"); continue; }
      const count = op === CURVE ? 6 : 2, at: string[] = [];
      for (let c = 0; c < count; c += 2) at.push(X(d[i + c]), Y(d[i + c + 1]));
      i += count;
      out.push(`${at.join(" ")} ${op === MOVE ? "m" : op === LINE ? "l" : "c"}`);
    }
    return out.join("\n");
  };
  const body = painted ? [`q ${n(page.w * k)} 0 0 ${n(page.h * k)} ${n(dx)} ${n(dy)} cm /Painting Do Q`] : [];
  body.push("1 J 1 j");
  for (const m of marks) {
    if (!m.path.length) continue;
    body.push("q");
    if (m.clip) body.push(trace(rect(m.clip)), "W n");
    if (seen(m) < 100) body.push(`/A${seen(m)} gs`);
    if (m.fill) body.push(`${colour(m.fill)} rg`);
    // Thinner than this and an office printer drops the line.
    if (m.stroke) body.push(`${colour(m.stroke)} RG ${n(Math.max(0.2, (m.width ?? 0.02) * k))} w`);
    body.push(trace(m.path), m.fill && m.stroke ? "B" : m.fill ? "f" : "S", "Q");
  }
  return body.join("\n");
}

const utf16 = (s: string) => `<FEFF${[...Array(s.length).keys()].map((i) => s.charCodeAt(i).toString(16).padStart(4, "0")).join("").toUpperCase()}>`;

/** One page. `content` is packed with zlib, as `CompressionStream("deflate")` does it. `bleed` is how many centimetres are drawn outside the page, for a print shop to cut away; nobody else sees them. */
export function pdfFile(content: Uint8Array, size: { w: number; h: number }, title: string, seeThrough: readonly number[] = [], painting: Jpeg | null = null, bleed = 0): Uint8Array {
  const box = (o: number) => `[${n(-o * PT)} ${n(-o * PT)} ${n((size.w + o) * PT)} ${n((size.h + o) * PT)}]`;
  const enc = new TextEncoder(), parts: Uint8Array[] = [], offsets: number[] = [];
  let length = 0;
  const add = (b: string | Uint8Array) => { const bytes = typeof b === "string" ? enc.encode(b) : b; parts.push(bytes); length += bytes.length; };
  const object = (id: number, ...body: (string | Uint8Array)[]) => { offsets[id] = length; add(`${id} 0 obj\n`); body.forEach(add); add("\nendobj\n"); };
  const states = seeThrough.length ? `/ExtGState << ${seeThrough.map((a) => `/A${a} << /CA ${a / 100} /ca ${a / 100} >>`).join(" ")} >> ` : "";
  add("%PDF-1.4\n");
  add(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(3, `<< /Type /Page /Parent 2 0 R /MediaBox ${box(bleed)} ${bleed ? `/BleedBox ${box(bleed)} /TrimBox ${box(0)} /CropBox ${box(0)} ` : ""}/Resources << ${states}${painting ? "/XObject << /Painting 6 0 R >> " : ""}>> /Contents 4 0 R >>`);
  object(4, `<< /Length ${content.length} /Filter /FlateDecode >>\nstream\n`, content, "\nendstream");
  object(5, `<< /Title ${utf16(title)} /Creator (Rose) >>`);
  if (painting) object(6, `<< /Type /XObject /Subtype /Image /Width ${painting.width} /Height ${painting.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${painting.data.length} >>\nstream\n`, painting.data, "\nendstream");
  const xref = length, last = painting ? 6 : 5;
  add(`xref\n0 ${last + 1}\n0000000000 65535 f \n${Array.from({ length: last }, (_, i) => i + 1).map((i) => `${String(offsets[i]).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${last + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
