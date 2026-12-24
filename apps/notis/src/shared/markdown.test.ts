import { describe, expect, it } from "vitest";
import { continueList, heading, plain, toggleBox, togglePrefix, toggleWrap } from "./markdown";

/** "a|b|c": the selection is between the bars; one bar is just the caret. */
const at = (s: string) => { const a = s.indexOf("|"); const b = s.lastIndexOf("|"); return { text: s.replaceAll("|", ""), start: a, end: a === b ? a : b - 1 }; };
const show = (e: { text: string; start: number; end: number } | null) => e && (e.start === e.end ? `${e.text.slice(0, e.start)}|${e.text.slice(e.start)}` : `${e.text.slice(0, e.start)}|${e.text.slice(e.start, e.end)}|${e.text.slice(e.end)}`);

describe("plain", () => {
  it("reads as words", () => {
    expect(plain("# Plan\n\n**Fet** och *lutad*, se [sidan](https://x.se) `kod`\n- [ ] Ett\n- Två\n> Citat")).toBe("Plan\nFet och lutad, se sidan kod\n• Ett\n• Två\nCitat");
    expect(plain("| A | B |\n| --- | :-: |\n| 1 | 2 |")).toBe("A, B\n1, 2");
  });
  it("leaves ordinary text alone", () => {
    for (const s of ["2 * 3 * 4 = 24", "snake_case och a*b", "Ring #huset, 5-6 st"]) expect(plain(s)).toBe(s);
  });
  it("finds a heading that comes first", () => {
    expect(heading("## Köket **nu**\nmåla")).toEqual({ title: "Köket nu", rest: "måla" });
    expect(heading("#huset måla")).toBeNull();
  });
});

describe("writing Markdown", () => {
  const wrap = (s: string) => { const e = at(s); return show(toggleWrap(e.text, e.start, e.end, "**")); };
  const line = (s: string, p: string) => { const e = at(s); return show(togglePrefix(e.text, e.start, e.end, p)); };
  const enter = (s: string) => { const e = at(s); return show(continueList(e.text, e.start)); };

  it("marks and unmarks", () => {
    expect(wrap("en |fet| text")).toBe("en **|fet|** text");
    expect(wrap("en **|fet|** text")).toBe("en |fet| text");
    expect(wrap("en |**fet**| text")).toBe("en |fet| text");
    expect(wrap("en |")).toBe("en **|**");
  });
  it("starts lines, changes the kind and takes it off", () => {
    expect(line("ett\ntv|å\ntre", "## ")).toBe("ett\n## två|\ntre");
    expect(line("|ett\ntvå|\ntre", "- ")).toBe("|- ett\n- två|\ntre");
    expect(line("- et|t", "- [ ] ")).toBe("- [ ] ett|");
    expect(line("- et|t", "- ")).toBe("ett|");
  });
  it("goes on with a list, and ends it", () => {
    expect(enter("- ett|")).toBe("- ett\n- |");
    expect(enter("- [x] ett|")).toBe("- [x] ett\n- [ ] |");
    expect(enter("9. nio|")).toBe("9. nio\n10. |");
    expect(enter("- ett\n- |")).toBe("- ett\n|");
    expect(enter("text|")).toBeNull();
  });
  it("ticks one box", () => {
    const text = "Se:\n- [ ] ett\n- [ ] två";
    expect(toggleBox(text, 14)).toBe("Se:\n- [ ] ett\n- [x] två");
    expect(toggleBox(toggleBox(text, 4), 4)).toBe(text);
  });
});
