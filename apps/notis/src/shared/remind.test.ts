import { describe, expect, it } from "vitest";
import { at, remindIn, remindOffers } from "./remind";

// A Thursday at ten.
const said = at("2026-12-24", 10);
describe("remindIn", () => {
  it.each([
    ["Ring verkstan på måndag", at("2026-12-28", 9)], ["Ring verkstan på måndag kl 15.30", at("2026-12-28", 15, 30)], ["Hämta paket i morgon klockan 8", at("2026-12-25", 8)], ["Släng soporna i kväll", at("2026-12-24", 18)],
    ["Ta ut köttet idag", at("2026-12-24", 18)], ["Möte i dag kl 14", at("2026-12-24", 14)], ["Vattna kl 8", at("2026-12-25", 8)], ["Vattna kl 12", at("2026-12-24", 12)], ["Ta ut brödet om 20 minuter", said + 20 * 60_000],
    ["Ring tillbaka om en timme", said + 3_600_000], ["Titta till degen om en kvart", said + 900_000], ["Tvätta bilen på lördag eftermiddag", at("2026-12-26", 14)], ["Besiktning 14 maj", at("2027-05-14", 9)], ["Ring i morgon bitti", at("2026-12-25", 7)],
  ])("%s", (text, when) => expect(new Date(remindIn(text, said)!).toString()).toBe(new Date(when).toString()));
  it.each(["Köp mjölk", "Möte i dag kl 9", "Huset har 14 fönster", "Klockan är sönder", "Det tog om och om igen"])("nothing in: %s", (text) => expect(remindIn(text, said)).toBeNull());
  it("is over when it has been", () => {
    expect(remindIn("Ring på måndag", said, at("2026-12-29", 9))).toBeNull();
  });
});
it("offers what the note says first, and nothing that has been", () => {
  expect(remindOffers("Ring på måndag", said, said)).toEqual([at("2026-12-28", 9), at("2026-12-24", 18), at("2026-12-25", 9)]);
  expect(remindOffers("Köp mjölk", said, at("2026-12-24", 20))).toEqual([at("2026-12-25", 9), at("2026-12-31", 9)]);
});
