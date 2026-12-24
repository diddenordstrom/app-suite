import { describe, expect, it } from "vitest";
import { listText, makeList, parseList, soundsLikeList } from "./list";

const items = (text: string) => makeList(text).items.map((i) => i.text);

describe("lists", () => {
  it("read back as they were written", () => {
    const text = "Packlista #resor\n- [x] Tält\n- [ ] Karta";
    expect(parseList(text)).toEqual({ title: "Packlista #resor", items: [{ text: "Tält", done: true }, { text: "Karta", done: false }] });
    expect(listText(parseList(text)!)).toBe(text);
  });
  it("are only notes that are nothing but a list", () => {
    expect(parseList("Hej")).toBeNull();
    expect(parseList("- [ ] Ett\nmer text")).toBeNull();
  });
  it("are made from what was said", () => {
    expect(makeList("Packlista fjällen: regnkläder, stormkök och gas, kängor och karta. #resor")).toMatchObject({ title: "Packlista fjällen #resor" });
    expect(items("Packlista: regnkläder, tält, kängor och karta.")).toEqual(["Regnkläder", "Tält", "Kängor", "Karta"]);
    expect(items("Salt och peppar")).toEqual(["Salt och peppar"]);
    expect(items("Köp skruv. Måla dörren.")).toEqual(["Köp skruv", "Måla dörren"]);
  });
  it("are recognised when the text says so, spoken or written", () => {
    expect(soundsLikeList("Packlista för fjällen, tält, kåsa och karta.")).toBe(true);
    expect(makeList("Packlista för fjällen, tält, kåsa och karta.")).toMatchObject({ title: "Packlista för fjällen", items: [{ text: "Tält" }, { text: "Kåsa" }, { text: "Karta" }] });
    expect(soundsLikeList("Listade ut hur kranen sitter, den var trasig")).toBe(false);
    expect(soundsLikeList("Listan är borta.")).toBe(false);
  });
  it("are made from lines, with the first as title", () => {
    expect(makeList("Handla\n- mjölk\n2. bröd\n• ost")).toEqual({ title: "Handla", items: ["mjölk", "bröd", "ost"].map((text) => ({ text, done: false })) });
  });
});
