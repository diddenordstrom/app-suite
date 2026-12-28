import { describe, expect, it } from "vitest";
import { bookKey, mainTitle, personName } from "./bookkey";

describe("the same book", () => {
  it("is known across catalogues", () => {
    expect(bookKey("Aniara : en revy om människan i tid och rum", personName("Martinson, Harry, 1904-1978"))).toBe(bookKey("Aniara", "Harry Martinson"));
    expect(bookKey("Tomorrow, and tomorrow, and tomorrow", "Gabrielle Zevin")).toBe(bookKey("Tomorrow, and Tomorrow, and Tomorrow", "Zevin"));
    expect(bookKey("Händelser vid vatten", "Kerstin Ekman")).toBe(bookKey("Handelser Vid Vatten", "Kerstin Ekman"));
    expect(bookKey("Stöld", "Ann-Helén Laestadius")).not.toBe(bookKey("Stöld", "James Patterson"));
  });
  it("reads names and titles", () => {
    expect(personName("Rosling, Hans")).toBe("Hans Rosling");
    expect(personName("Prokopios, ca 500-ca 560")).toBe("Prokopios");
    expect(mainTitle("Dungeon Crawler Carl (svensk utgåva)")).toBe("Dungeon Crawler Carl");
    expect(mainTitle("(Un)happy")).toBe("(Un)happy");
    expect(mainTitle("Factfulness: Ten Reasons We're Wrong")).toBe("Factfulness");
  });
});
