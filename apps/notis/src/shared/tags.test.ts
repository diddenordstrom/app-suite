import { describe, expect, it } from "vitest";
import { dropInText, renameIn, renameInText, findTags, fixName, guessNames, markTags, sharedNames, parseTag, tagsNotIn, retag, soundKey, splitSentences, splitTags } from "./tags";

const known = ["@Karin", "@Kristoffer", "@Bo", "#bilen", "#dad-lore"];

describe("parseTag", () => {
  it("keeps a person's spelling and folds a topic", () => {
    expect(parseTag(" @Anna  Karlsson ")).toBe("@Anna Karlsson");
    expect(parseTag("Dad Lore")).toBe("#dad-lore");
    expect(parseTag("#Örebro!")).toBe("#örebro");
  });
  it("refuses an empty one", () => {
    for (const s of ["", "@", "# ", "--", "!?"]) expect(parseTag(s)).toBeNull();
  });
});

describe("findTags", () => {
  it("finds written tags and known names, with a genitive", () => {
    expect(findTags("Karins tomater. #grannar", known)).toEqual(["#grannar", "@Karin"]);
    expect(findTags("Tvätta bilen före helgen", known)).toEqual(["#bilen"]);
    expect(findTags("Fixade kranen, ren dad lore", known)).toEqual(["#dad-lore"]);
  });
  it("uses the spelling the user already has", () => {
    expect(findTags("Ring @karin", known)).toEqual(["@Karin"]);
  });
  it("does not find names inside words, mail addresses or links", () => {
    expect(findTags("Bor i Borås, Katarina hälsar", known)).toEqual([]);
    expect(findTags("mejla a@example.com, se https://x.se/#del", known)).toEqual([]);
  });
});

describe("other names", () => {
  const karl = [{ tag: "@Karl", also: ["Kalle", "KG"] }];
  it("find the same person", () => {
    for (const s of ["Kalle ringde", "KGs båt", "träffade @kalle", "Karl!"]) expect(findTags(s, karl)).toEqual(["@Karl"]);
  });
  it("are suggested when misheard", () => {
    expect(guessNames("Calle ringde", karl)).toEqual([{ heard: "Calle", name: "Kalle" }]);
  });
});

describe("someone else's", () => {
  const dad = [{ tag: "@Karl", also: ["Pappa", "farsan", "min tjej"] }];
  it.each(["Pappa ringde", "Fikade hos pappa", "Hos pappa i dag", "Lagade mat medans pappa sov", "Vår pappa fyller år", "Min pappa och Lisas mamma", "pappas bil", "Bilen är pappas", "Lisas pappa ringde pappa", "Åkte till stan. Tills pappa kom", "Köpte is, pappa åt", "Åt med min tjej"])("mine: %s", (s) =>
    expect(findTags(s, dad)).toEqual(["@Karl"]));
  it.each(["Lisas pappa är sjuk", "Lars pappa", "Micke och hans pappa fiskar", "Hennes gamla pappa", "Är din pappa hemma?", "Hon ringde sin pappa", "Grannens farsan", "kompisens pappa", "barnens pappa", "Max pappa", "Lisa's pappa", "hans pappas bil"])("not mine: %s", (s) =>
    expect(findTags(s, dad)).toEqual([]));
  it("is not about names, or subjects", () => {
    expect(findTags("Träffade Lars Karin och Bo", ["@Karin"])).toEqual(["@Karin"]);
    expect(findTags("Tvättade Lisas bil", ["#bil"])).toEqual(["#bil"]);
  });
});

describe("full names", () => {
  const one = ["@Eva Andersson", "@Sven Andersson", "@Bo Ek"];
  const two = [...one, "@Sven Nilsson"];
  it.each([
    ["Fikade med Eva", "@Eva Andersson"], ["Evas kaka", "@Eva Andersson"], ["Sven Andersson ringde", "@Sven Andersson"], ["@Sven har fyllt år", "@Sven Andersson"], ["Lunch med @Eva Andersson i dag", "@Eva Andersson"],
    ["Middag hos Anderssons", "@Andersson"], ["Familjen Andersson kom", "@Andersson"], ["Besökte Andersson i Umeå", "@Andersson"], ["@Andersson bjöd på mat", "@Andersson"], ["Eva bjöd hem oss till Anderssons", "@Eva Andersson @Andersson"],
    ["Träffade Sven Nilsson", ""], ["Pratade med Nils Andersson", ""], ["En ek föll", ""], ["Evakuering", ""],
  ])("%s", (text, tags) => expect(findTags(text, one).join(" ")).toBe(tags));
  it("someone outside the family is not counted in, but is still found", () => {
    const alone = [{ tag: "@Nils Andersson", also: [], outside: true }];
    expect(findTags("Middag hos Anderssons", alone)).toEqual([]);
    expect(findTags("Nils ringde", alone)).toEqual(["@Nils Andersson"]);
  });
  it("written with a last name the first time is one new person", () => {
    expect(findTags("Pratade med @Bo Holm i dag", ["@Eva Holm"])).toEqual(["@Bo Holm"]);
    expect(findTags("Pratade med @Sven Nilsson", one)).toEqual(["@Sven Nilsson"]);
    expect(findTags("Fikade med @Bo Holm", ["@Bo"])).toEqual(["@Bo"]);
    expect(findTags("Fikade med @Bo och Eva", [])).toEqual(["@Bo"]);
    expect(markTags("Hej @Bo Holm nu").filter((p) => p.tag).map((p) => p.text)).toEqual(["@Bo Holm"]);
    expect(tagsNotIn("Hej @Bo Holm", ["@Bo Holm", "#x"])).toEqual(["#x"]);
  });
  it("a first name two share is a question", () => {
    expect(findTags("Sven ringde, och @Sven igen", two)).toEqual([]);
    expect(sharedNames("Sven ringde", two)).toEqual(["@Sven Andersson", "@Sven Nilsson"]);
    expect(sharedNames("Sven Nilsson ringde", two)).toEqual([]);
    expect(findTags("Sven Nilsson ringde", two)).toEqual(["@Sven Nilsson"]);
  });
  it("unless one of them has been given it", () => {
    expect(findTags("Sven ringde", [...one, { tag: "@Sven Nilsson", also: ["Sven"] }])).toEqual(["@Sven Nilsson"]);
    expect(findTags("Sven ringde", [...one, "@Sven"])).toEqual(["@Sven"]);
  });
  it("a title is no first name, and what follows it no family", () => {
    expect(findTags("Bo ringde", ["@Farbror Bo"])).toEqual(["@Farbror Bo"]);
    expect(findTags("Micke kom", ["@Micke jobbet"])).toEqual(["@Micke jobbet"]);
  });
});

describe("showing tags", () => {
  it("marks those in the text and lists the rest", () => {
    expect(markTags("Hej @Karin, a@b.se #x").filter((p) => p.tag).map((p) => p.text)).toEqual(["@Karin", "#x"]);
    expect(tagsNotIn("Köp slang #huset", ["#huset", "@Karin"])).toEqual(["@Karin"]);
  });
});

const tagger = (text: string) => findTags(text, known);
describe("tags in Markdown", () => {
  it("are not headings, code, numbers, colours or packages", () => {
    expect(findTags("# Rubrik\n## Bilen\nse #12, `#kod` och #1f1b26\n```\n#define x\n```\n@types/node", [])).toEqual([]);
    expect(findTags("**#viktigt** och (#idé) #fade", [])).toEqual(["#viktigt", "#idé", "#fade"]);
  });
});

describe("renaming", () => {
  it("changes the tag and where it is written, nothing like it", () => {
    expect(renameInText("Hej #Bil, #bilen och #bil.", "#bil", "#bilen")).toBe("Hej #bilen, #bilen och #bilen.");
    expect(renameIn(["#bil", "@Bo", "#bilen"], "#bil", "#bilen")).toEqual(["#bilen", "@Bo"]);
  });
  it("leaves the word when the tag goes", () => {
    expect(dropInText("Tvätta #bil och #bilen", "#bil")).toBe("Tvätta bil och #bilen");
    expect(dropInText("Med @Eva Ek, @Eva", "@Eva Ek")).toBe("Med Eva Ek, @Eva");
  });
  it("leaves the text when the new name has a space", () => {
    expect(renameInText("Med @Bo", "@Bo", "@Bo Ek")).toBe("Med @Bo");
  });
});

describe("retag", () => {
  it("keeps a tag added by hand and does not bring back one taken off", () => {
    expect(retag(["#huset"], "Karin ringde", "Karin ringde igen", tagger)).toEqual(["#huset"]);
  });
  it("follows what the edit brought in and took out", () => {
    expect(retag(["@Karin", "#huset"], "Karin ringde", "Kristoffer ringde", tagger)).toEqual(["#huset", "@Kristoffer"]);
  });
});

describe("names that sound alike", () => {
  it("hears the same name through its spellings", () => {
    for (const s of ["Christofer", "Kristofer", "Kristopher"]) expect(soundKey(s)).toBe(soundKey("Kristoffer"));
    expect(soundKey("Carin")).toBe(soundKey("Karin"));
    expect(soundKey("Karin")).not.toBe(soundKey("Karl"));
  });
  it("suggests a person and fixes the text", () => {
    const text = "Kristofer kommer i kväll";
    const [guess] = guessNames(text, known);
    expect(guess).toEqual({ heard: "Kristofer", name: "Kristoffer" });
    expect(fixName(text, guess)).toBe("Kristoffer kommer i kväll");
  });
  it("says nothing about a name spelled right", () => {
    expect(guessNames("Kristoffer och Karins katt", known)).toEqual([]);
  });
});

describe("splitting", () => {
  it("cuts at sentences, not inside numbers or abbreviations", () => {
    expect(splitSentences("Karin fick jobb. Hon börjar kl. 8.30 i mars! Vill ha en stekpanna."))
      .toEqual(["Karin fick jobb.", "Hon börjar kl. 8.30 i mars!", "Vill ha en stekpanna."]);
  });
  it("keeps tags written last with the sentence before", () => {
    expect(splitSentences("Karin fick jobb. Vill ha en panna. @Karin #klappar")).toEqual(["Karin fick jobb.", "Vill ha en panna. @Karin #klappar"]);
    expect(splitSentences("Ring på fredag. @Karin fyller år.")).toEqual(["Ring på fredag.", "@Karin fyller år."]);
  });
  it("lets people follow every piece and a topic only where it is mentioned", () => {
    expect(splitTags(["@Karin", "#bilen", "#viktigt"], ["Fick nytt jobb.", "Lånar bilen."], tagger))
      .toEqual([["@Karin", "#viktigt"], ["@Karin", "#viktigt", "#bilen"]]);
  });
});
