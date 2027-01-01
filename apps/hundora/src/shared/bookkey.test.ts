import { describe, expect, it } from "vitest";
import { bookKey, isbn13, isbnLike, mainTitle, personName } from "./bookkey";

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

it("knows an ISBN however it is written, and when it can't be right", () => {
  for (const s of ["9789100117610", "978-91-0-011761-0", " 978 91 0 011761 0 ", "ISBN: 978\u201191\u20110\u2011011761\u20110", "ISBN-13 9789100117610", "91-0-011761-7"]) expect(isbn13(s), s).toBe("9789100117610");
  expect(isbn13("0-8044-2957-X")).toBe("9780804429573");
  expect(isbn13("0441013597")).toBe("9780441013593");
  for (const s of ["9789100117611", "0441013598"]) { expect(isbnLike(s), s).not.toBeNull(); expect(isbn13(s), s).toBeNull(); }
  for (const s of ["1984", "1234567890123", "978910011761", "Kallocain 9789100117610", ""]) expect(isbnLike(s), s).toBeNull();
});
