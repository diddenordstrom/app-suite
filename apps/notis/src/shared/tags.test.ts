import { describe, expect, it } from "vitest";
import { renameIn, renameInText, findTags, fixName, guessNames, markTags, parseTag, tagsNotIn, retag, soundKey, splitSentences, splitTags } from "./tags";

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
