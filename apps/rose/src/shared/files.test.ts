import { describe, expect, it } from "vitest";
import { circle, polyline, type Mark } from "./draw";
import { DPI, dotsOf, formatOf, svgFile, tiffHead, withDpi } from "./files";
import { PAGE, SIZES } from "./print";

describe("the files", () => {
  it("falls back on PDF", () => {
    expect(formatOf("tiff")).toBe("tiff");
    for (const no of [null, "", "exe"]) expect(formatOf(no)).toBe("pdf");
  });
  it("keeps every TIFF under the 150 MB that print shops take", () => {
    for (const s of SIZES) expect(dotsOf(s.w, DPI[s.id]) * dotsOf(s.h, DPI[s.id]) * 3).toBeLessThan(150e6);
  });
  it("says where each strip of a TIFF is, with no gap between them", () => {
    for (const [w, h, rows] of [[7, 1100, 512], [5, 100, 512]]) {
      const head = tiffHead(w, h, rows, 240), v = new DataView(head.buffer), tags = new Map<number, { count: number; value: number }>();
      expect(String.fromCharCode(head[0], head[1])).toBe("II");
      for (let i = 0; i < v.getUint16(8, true); i++) { const at = 10 + i * 12; tags.set(v.getUint16(at, true), { count: v.getUint32(at + 4, true), value: v.getUint16(at + 2, true) === 3 ? v.getUint16(at + 8, true) : v.getUint32(at + 8, true) }); }
      expect([tags.get(256)?.value, tags.get(257)?.value]).toEqual([w, h]);
      const list = (id: number) => { const { count, value } = tags.get(id)!; return count === 1 ? [value] : Array.from({ length: count }, (_, i) => v.getUint32(value + i * 4, true)); };
      const from = list(273), size = list(279);
      expect(from[0]).toBe(head.length);
      from.slice(1).forEach((f, i) => expect(f).toBe(from[i] + size[i]));
      expect(size.reduce((a, b) => a + b, 0)).toBe(w * h * 3);
      expect(v.getUint32(tags.get(282)!.value, true)).toBe(240);
    }
  });
  it("writes the size on paper in a JPEG, whether or not there was room for it", () => {
    const jfif = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xdb]), other = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 9]);
    for (const j of [jfif, other]) expect([...withDpi(j, 300).slice(13, 18)]).toEqual([1, 1, 44, 1, 44]);
    expect([...withDpi(other, 300).slice(-3)]).toEqual([0xff, 0xdb, 9]);
  });
  it("makes an SVG in centimetres, with words that can't break it", () => {
    const marks: Mark[] = [{ path: polyline([[1, 2], [3, 4]]), stroke: "#112233", width: 0.05, alpha: 0.5, clip: { x0: 0, y0: 0, x1: 9, y1: 9 } }, { path: circle(5, 5, 1), fill: "#445566", clip: { x0: 0, y0: 0, x1: 9, y1: 9 } }];
    const file = svgFile(marks, PAGE, SIZES[1], 'A <b> & "c"', null);
    expect(file).toContain('width="50cm" height="70cm" viewBox="0 0 50 70"');
    expect(file).toContain('d="M1 2L3 4"');
    expect(file).toContain("A &lt;b&gt; &amp; &quot;c&quot;");
    expect(file.match(/<clipPath/g)).toHaveLength(1);
    expect(file).not.toContain("<image");
  });
});
