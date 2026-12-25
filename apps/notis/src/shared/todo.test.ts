import { describe, expect, it } from "vitest";
import { todoIn } from "./todo";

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
    expect(rows("Att göra: mät räcket", true, ["#dagbok"])).toBeNull();
  });
});
