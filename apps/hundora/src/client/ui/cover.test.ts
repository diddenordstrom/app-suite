import { describe, expect, it } from "vitest";
import { drawing, spines, titleSize, wrapTitle } from "./cover";

describe("a drawn cover", () => {
  it("looks the same every time", () => {
    expect(drawing("Doktor Glas")).toEqual(drawing("doktor glas"));
  });
  it("is never green on green", () => {
    for (const title of "ABCDEFGHIJKLMNOPQRSTUVXYZ") expect(drawing(title, true).paper).not.toBe("#0b5a43");
  });
  it("fits any title above the picture", () => {
    for (const title of ["Ö", "Doktor Glas", "Hundraåringen som klev ut genom fönstret och försvann", "Tomorrow, and Tomorrow, and Tomorrow", "Världsomseglingsupplevelser", "Lättläst-serien"]) {
      const { lines, size } = wrapTitle(title);
      expect(lines.length * size, title).toBeLessThanOrEqual(67);
      for (const l of lines) expect(l.length * size * 0.66, `${title}: ${l}`).toBeLessThanOrEqual(87);
      expect(lines.join("").replace(/[\s-]/g, "")).toBe(title.toUpperCase().replace(/[\s-]/g, ""));
    }
  });
  it("never puts two spines of one colour side by side", () => {
    const row = spines(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "A", "A", "A"]);
    row.slice(1).forEach((s, i) => expect(s.ground).not.toBe(row[i].ground));
  });
  it("makes room for long titles in headings", () => {
    expect(titleSize("Dune", 58)).toBe("3.625rem");
    expect(parseFloat(titleSize("Hundraåringen som klev ut genom fönstret och försvann", 58))).toBeLessThan(2.6);
  });
});
