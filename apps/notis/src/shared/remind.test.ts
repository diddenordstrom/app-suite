import { describe, expect, it } from "vitest";
import { at, eventIn, eventsIn, remindIn, remindOffers } from "./remind";

// A Thursday at ten.
const said = at("2026-12-24", 10);
describe("remindIn", () => {
  it.each([
    ["Ring verkstan på måndag", at("2026-12-28", 9)], ["Ring verkstan på måndag kl 15.30", at("2026-12-28", 15, 30)], ["Hämta paket i morgon klockan 8", at("2026-12-25", 8)], ["Släng soporna i kväll", at("2026-12-24", 18)],
    ["Ta ut köttet idag", at("2026-12-24", 18)], ["Möte i dag kl 14", at("2026-12-24", 14)], ["Vattna kl 8", at("2026-12-25", 8)], ["Vattna kl 12", at("2026-12-24", 12)], ["Ta ut brödet om 20 minuter", said + 20 * 60_000],
    ["Ring tillbaka om en timme", said + 3_600_000], ["Titta till degen om en kvart", said + 900_000], ["Tvätta bilen på lördag eftermiddag", at("2026-12-26", 14)], ["Besiktning 14 maj", at("2027-05-14", 9)], ["Ring i morgon bitti", at("2026-12-25", 7)],
    ["Tandläkare fredag klockan tio", at("2026-12-25", 10)], ["Fika i morgon halv tre", at("2026-12-25", 14, 30)], ["Fika i morgon klockan 3", at("2026-12-25", 15)], ["Bio på lördag kväll klockan åtta", at("2026-12-26", 20)],
    ["Flyget går i morgon kl 05.40", at("2026-12-25", 5, 40)], ["Upp tidigt på måndag, klockan fem", at("2026-12-28", 5)], ["Möte på måndag kvart över två", at("2026-12-28", 14, 15)], ["Möte på måndag klockan kvart i nio", at("2026-12-28", 8, 45)],
    ["Kalas den tolfte januari", at("2027-01-12", 9)], ["Kalas den 12:e januari klockan två", at("2027-01-12", 14)], ["Lämna bilen i morgon klockan 4 på morgonen", at("2026-12-25", 4)],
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

describe("eventIn", () => {
  it.each([
    ["Tandläkaren på måndag klockan tio", { start: at("2026-12-28", 10) }], ["Kristoffer fyller år 14 maj", { day: "2027-05-14" }], ["Middag i kväll kl 19", { start: at("2026-12-24", 19) }], ["Åker om två veckor", { day: "2027-01-07" }],
  ])("%s", (text, event) => expect(eventIn(text, said)).toEqual(event));
  it.each(["Köp mjölk", "Karin ringde idag", "De flyttar i mars", "Ta tag i förrådet till sommaren", "Ring nästa vecka", "Träning varje fredag kväll", "Möte i dag kl 9", "Halv sju-tåget var sent", "Mamma ringde i fredags"])("nothing in: %s", (text) => expect(eventIn(text, said)).toBeNull());
  it("is over when it has been", () => expect(eventIn("Kalas på måndag", said, at("2026-12-29", 9))).toBeNull());
});

it("keeps each time with the day in the same sentence", () => {
  expect(eventsIn("Karin ringde. Låna släpet på lördag kl. 10. Köp mjölk!\n- [ ] Tårta till **kalaset** på söndag", said)).toEqual([
    { title: "Låna släpet på lördag kl. 10", start: at("2026-12-26", 10) }, { title: "Tårta till kalaset på söndag", day: "2026-12-27" },
  ]);
});
