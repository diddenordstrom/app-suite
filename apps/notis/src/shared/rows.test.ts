import { describe, expect, it } from "vitest";
import { DEFAULT_LISTEN, heardTags, marked, rowsIn, tellIn, tickRow } from "./rows";

const L = DEFAULT_LISTEN;
const both = ["#att-göra", "#inköp"];
const rows = (text: string, tags?: string[], listen = L) => rowsIn({ text, tags: tags ?? heardTags(text, listen) }, listen).map((r) => `${r.kind === "todo" ? "gör" : "köp"}: ${r.text}${r.done ? " ✓" : ""}`);

describe("rows in what was said", () => {
  it.each([
    ["Jag måste ringa Johan om släpkärran.", ["gör: Ringa Johan om släpkärran"]],
    ["Måste vi boka tåg?", ["gör: Boka tåg"]],
    ["Och jag får inte glömma att boka tid för däckbyte.", ["gör: Boka tid för däckbyte"]],
    ["Kom ihåg att ringa Lisa kl. 9.30 i morgon.", ["gör: Ringa Lisa kl. 9.30 i morgon"]],
    ["Att göra: ring Karin.", ["gör: Ring Karin"]],
    ["Att göra, boka tid för däckbyte, lämna tillbaka borren och ring Karin.", ["gör: Boka tid för däckbyte", "gör: Lämna tillbaka borren", "gör: Ring Karin"]],
    ["Att göra:\n- Mät räcket\n- Köp skruv", ["gör: Mät räcket", "gör: Köp skruv"]],
    ["Vi behöver mjölk, bröd och batterier.", ["köp: Mjölk", "köp: Bröd", "köp: Batterier"]],
    ["Vi måste köpa skruv.", ["köp: Skruv"]],
    ["Köp mjölk och ost", ["köp: Mjölk", "köp: Ost"]],
    ["Vi behöver boka tid.", ["gör: Boka tid"]],
    ["Jag behöver boka tandläkaren och köpa kaffe.", ["gör: Boka tandläkaren", "köp: Kaffe"]],
    ["Vi måste städa garaget och ringa Johan.", ["gör: Städa garaget", "gör: Ringa Johan"]],
    ["Jag måste ringa Johan om släpkärran till altanen och vi behöver mjölk och batterier och jag får inte glömma att boka tid för däckbyte.", ["gör: Ringa Johan om släpkärran till altanen", "köp: Mjölk", "köp: Batterier", "gör: Boka tid för däckbyte"]],
    ["Jag måste ringa Johan innan vi måste åka.", ["gör: Ringa Johan innan vi måste åka"]],
    ["Karin sa att vi måste köpa skruv.", ["köp: Skruv"]],
    ["Kaffet är slut.", ["köp: Kaffe"]], ["Mjölken och diskmedlet är slut hemma.", ["köp: Mjölk", "köp: Diskmedel"]], ["Det är slut på blöjor.", ["köp: Blöjor"]],
  ])("%s", (text, want) => expect(rows(text)).toEqual(want));
  it.each([
    "Jag måste säga att maten var god.", "Vi behöver prata om semestern.", "Vi behöver tid.", "Karin måste vila.", "Johan ska köpa hus.", "Det var ett bra köp.", "Jag har mycket att göra i trädgården.", "Det är slut.", "Hon får inte glömma nycklarna.", "Han köpte en altandörr.",
  ])("nothing in: %s", (text) => expect(rows(text)).toEqual([]));

  it("one long walk is one note and five rows", () => {
    const text = "Gick en runda med Karin. Hon är nervös inför provet. Jag måste ringa Johan om släpkärran. Vi behöver mjölk, bröd och batterier. Och jag får inte glömma att boka tid för däckbyte.";
    expect(rows(text)).toEqual(["gör: Ringa Johan om släpkärran", "köp: Mjölk", "köp: Bröd", "köp: Batterier", "gör: Boka tid för däckbyte"]);
    expect(heardTags(text, L)).toEqual(both);
  });
  it("goes by the user's own words", () => {
    const listen = { ...L, todo: { on: ["får fan", "fixlist*"], not: ["vänta"] } };
    expect(rows("Vi får fan ringa Lisa. Jag måste sova.", undefined, listen)).toEqual(["gör: Ringa Lisa"]);
    expect(rows("Vi får fan vänta.", undefined, listen)).toEqual([]);
    expect(rows("Jag måste sova", undefined, { ...L, todo: { on: [], not: [] } })).toEqual([]);
  });
  it("shows nothing without the tag, and all of it when only the tag says so", () => {
    expect(rows("Jag måste ringa Karin.", ["#inköp-x"])).toEqual([]);
    expect(rows("Diskmedel, svampar", ["#inköp"])).toEqual(["köp: Diskmedel", "köp: Svampar"]);
    expect(rows("Däcken", ["#att-göra"])).toEqual(["gör: Däcken"]);
    expect(rows("Huset\n- [ ] Måla\n- [x] Mäta", ["#att-göra"])).toEqual(["gör: Måla", "gör: Mäta ✓"]);
  });
});

describe("done", () => {
  const tick = (text: string, k: number, done = true, tags = both) => tickRow(text, rowsIn({ text, tags }, L)[k], done);
  it("strikes the row where it stands, and nothing else", () => {
    const text = "Hej. Vi behöver mjölk, bröd och ost. Jag måste ringa Karin.";
    const one = tick(text, 1);
    expect(one).toBe("Hej. Vi behöver mjölk, ~~bröd~~ och ost. Jag måste ringa Karin.");
    const two = tick(one, 3);
    expect(two).toBe("Hej. Vi behöver mjölk, ~~bröd~~ och ost. ~~Jag måste ringa Karin~~.");
    expect(rows(two)).toEqual(["köp: Mjölk", "köp: Bröd ✓", "köp: Ost", "gör: Ringa Karin ✓"]);
    expect(tick(tick(two, 3, false), 1, false)).toBe(text);
  });
  it("ticks a box in a checklist", () => {
    const text = "Huset\n- [ ] Måla\n- [ ] Mäta";
    expect(tick(text, 1, true, ["#att-göra"])).toBe("Huset\n- [ ] Måla\n- [x] Mäta");
    expect(tick(tick(text, 1, true, ["#att-göra"]), 1, false, ["#att-göra"])).toBe(text);
  });
  it("takes a row out of something struck by hand", () => expect(tick("~~Vi behöver mjölk och ost~~", 0, false)).toBe("~~Vi behöver~~ mjölk ~~och ost~~"));
  it("shows what was heard", () => expect(marked({ text: "Hej. ~~Jag måste ringa Karin~~. Köp ost", tags: both }, L)).toEqual([
    { text: "Hej. " }, { text: "Jag måste ringa Karin", row: "done" }, { text: ". Köp " }, { text: "ost", row: "open" },
  ]));
});

describe("tellIn", () => {
  it.each([
    ["Prata om: killen som rastade en katt i koppel.", "Killen som rastade en katt i koppel."],
    ["Prata om en kille som rastade en katt.\n\nHan bara följde med.", "En kille som rastade en katt.\n\nHan bara följde med."],
    ["Att prata om, serien om fyrvaktare", "Serien om fyrvaktare"],
  ])("%s", (text, want) => expect(tellIn(text, L, true)).toBe(want));
  it.each(["Vi måste prata om semestern", "Prata om", "Prata om.", "Prata omkull någon"])("a note like any other: %s", (text) => expect(tellIn(text, L, true)).toBeNull());
  it("takes a mark when it is written", () => {
    expect(tellIn("Prata om katten i koppel", L, false)).toBeNull();
    expect(tellIn("Prata om: katten i koppel", L, false)).toBe("Katten i koppel");
  });
});
