import { describe, expect, it } from "vitest";
import { TROPES, type Fact } from "@/shared/api";
import { dealFor, draftOf, HAND } from "./think";

describe("the draft", () => {
  it("puts together what was said, and loses nothing", () => {
    const both = draftOf("Dune", { seen: [{ trope: "traitor", turned: false }, { trope: "chosen", turned: true }], felt: " den var seg. ", because: "alla pratar", example: "de äter middag…" });
    expect(both).toBe("Dune följer ett klassiskt grepp: förrädaren. Men den vänder på ett annat: den utvalde. Jag tyckte att den var seg, för att alla pratar, till exempel när de äter middag.");
    expect(draftOf("Dune", { seen: [], felt: "", because: "alla pratar", example: "" })).toBe("För att alla pratar.");
    expect(draftOf("Dune", { seen: [{ trope: "chosen", turned: true }], felt: "", because: "", example: "" })).toBe("Dune vänder på ett klassiskt grepp: den utvalde.");
    expect(draftOf("Dune", { seen: [], felt: "", because: "", example: " " })).toBe("");
  });
});
describe("the cards", () => {
  it("are all there once, with what is known in the first hand", () => {
    const fact = { trope: "chosen" } as Fact;
    for (let id = 1; id < 40; id++) {
      const cards = dealFor(id, [fact]);
      expect(new Set(cards).size).toBe(TROPES.length);
      expect(cards.slice(0, HAND)).toContain("chosen");
      expect(dealFor(id, [fact])).toEqual(cards);
    }
  });
});
