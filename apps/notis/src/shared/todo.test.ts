import { describe, expect, it } from "vitest";
import { rowsFor, tellIn, todoIn } from "./todo";

const projects = [{ tag: "#altanen", list: null }, { tag: "#fjäll-resan", list: null }];
const rows = (text: string, spoken = true, tags: string[] = []) => { const x = todoIn(text, { projects }, tags, spoken); return x && [x.project?.tag ?? null, ...x.items.map((i) => i.text)]; };

describe("todoIn", () => {
  it.each([
    ["Att göra: ring försäkringsbolaget.", [null, "Ring försäkringsbolaget"]],
    // As speech to text writes it.
    ["att göra ring försäkringsbolaget.", [null, "Ring försäkringsbolaget"]],
    ["Att göra, boka tid för däckbyte, lämna tillbaka borren och ring Karin.", [null, "Boka tid för däckbyte", "Lämna tillbaka borren", "Ring Karin"]],
    ["Att göra köp mjölk, bröd och ost.", [null, "Köp mjölk, bröd och ost"]],
    ["Att göra: ring Karin, hon vill veta om båten. Städa garaget.", [null, "Ring Karin, hon vill veta om båten", "Städa garaget"]],
    ["Att göra på altanen köp skruv och mät räcket.", ["#altanen", "Köp skruv", "Mät räcket"]],
    ["Att göra fjäll resan: boka stuga", ["#fjäll-resan", "Boka stuga"]],
    ["Att göra, lämna tillbaka borren och...", [null, "Lämna tillbaka borren"]],
    ["Todo: betala räkningen", [null, "Betala räkningen"]],
  ])("%s", (text, want) => expect(rows(text)).toEqual(want));
  it.each(["Att göra en altan kostar mycket", "Jag har mycket att göra", "Att göra", "Att göra.", "Todon var många"])("a note like any other: %s", (text) => expect(rows(text)).toBeNull());
  it("takes a mark when it is written", () => {
    expect(rows("Att göra ring Karin", false)).toBeNull();
    expect(rows("Att göra #altanen:\n- Mät räcket\n- Köp skruv", false)).toEqual(["#altanen", "Mät räcket", "Köp skruv"]);
  });
  it("goes to the project it is said on, and leaves the diary alone", () => {
    expect(rows("Att göra: mät räcket", true, ["#altanen"])).toEqual(["#altanen", "Mät räcket"]);
    expect(rowsFor("Att göra: mät räcket", { projects }, ["#dagbok"], true)).toBeNull();
  });
});

it("puts what is to be done on somebody's page in the list too, and remembers whose it was", () => {
  const items = (text: string, tags: string[]) => rowsFor(text, { projects }, tags, false)?.items.map((i) => i.text);
  expect(items("Att göra: köp present", ["@Karin"])).toEqual(["Köp present @Karin"]);
  expect(items("Att göra: ring Karin", ["@Karin"])).toEqual(["Ring Karin"]);
  expect(items("Att göra: ring Karin", ["#dagbok"])).toBeUndefined();
});

describe("tellIn", () => {
  it.each([
    ["Prata om: killen som rastade en katt i koppel.", "Killen som rastade en katt i koppel."],
    // As speech to text writes it, in paragraphs when it is long.
    ["Prata om en kille som rastade en katt.\n\nHan bara följde med.", "En kille som rastade en katt.\n\nHan bara följde med."],
    ["Att prata om, serien om fyrvaktare", "Serien om fyrvaktare"],
  ])("%s", (text, want) => expect(tellIn(text, ["@Karin"], true)).toBe(want));
  it.each(["Vi måste prata om semestern", "Prata om", "Prata om.", "Prata omkull någon"])("a note like any other: %s", (text) => expect(tellIn(text, [], true)).toBeNull());
  it("takes a mark when it is written, and leaves the diary alone", () => {
    expect(tellIn("Prata om katten i koppel", [], false)).toBeNull();
    expect(tellIn("Prata om: katten i koppel", [], false)).toBe("Katten i koppel");
    expect(tellIn("Prata om: katten i koppel", ["#dagbok"], true)).toBeNull();
  });
});
