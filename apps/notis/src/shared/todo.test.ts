import { describe, expect, it } from "vitest";
import { rowsFor, todoIn } from "./todo";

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

describe("rowsFor", () => {
  const talk = (text: string, spoken = true, tags: string[] = []) => { const x = rowsFor(text, { projects }, tags, spoken); return x && [x.place, ...x.items.map((i) => i.text)]; };
  it.each([
    ["Prata om: killen som rastade en katt i koppel.", ["talk", "Killen som rastade en katt i koppel"]],
    // As speech to text writes it, in paragraphs when it is long.
    ["Prata om en kille som rastade en katt, och katten bestämde.\n\nHan bara följde med.", ["talk", "En kille som rastade en katt, och katten bestämde. Han bara följde med"]],
    ["Att prata om, serien om fyrvaktare...", ["talk", "Serien om fyrvaktare..."]],
    ["Att göra: ring Karin", [null, "Ring Karin"]],
  ])("%s", (text, want) => expect(talk(text)).toEqual(want));
  it("takes a mark when it is written, and a row for each line", () => {
    expect(talk("Prata om katten i koppel", false)).toBeNull();
    expect(talk("Prata om:\n- katten, den i koppel\n- fyrvaktarna", false)).toEqual(["talk", "Katten, den i koppel", "Fyrvaktarna"]);
  });
  it.each(["Vi måste prata om semestern", "Prata om", "Prata om.", "Prata omkull någon"])("a note like any other: %s", (text) => expect(talk(text)).toBeNull());
  it("counts on somebody's page too, and remembers whose it was", () => {
    expect(talk("Prata om: Karin drack ur fel glas.", false, ["@Karin"])).toEqual(["talk", "Karin drack ur fel glas"]);
    expect(talk("Prata om: båten", true, ["@Karin"])).toEqual(["talk", "Båten @Karin"]);
    expect(talk("Att göra: köp present", false, ["@Karin"])).toEqual([null, "Köp present @Karin"]);
  });
  it("leaves the diary alone", () => expect(talk("Prata om: båten", true, ["#dagbok"])).toBeNull());
});
