import { describe, expect, it } from "vitest";
import type { Note, Rules } from "./api";
import { addText, autoLinks, DEFAULT_RULES, mergeText, polish, related, suggestTags, taggerFor } from "./rules";

const known = ["@Karin", "@Kristoffer", "#huset", "#bilen"];
const rules = (r: Partial<Rules> = {}): Rules => ({ ...DEFAULT_RULES, ...r });
let k = 0;
const note = (text: string, tags: string[] = [], id = `n${k++}`): Note => ({ id, text, tags, links: [], recordings: [], pictures: [], remindAt: null, happenedOn: null, createdAt: k, updatedAt: 0 });

describe("tags by the rules", () => {
  const text = "Karin var i nya huset";
  it("sets people and only suggests subjects, unless told otherwise", () => {
    expect(taggerFor(known, rules())(text)).toEqual(["@Karin"]);
    expect(suggestTags(text, ["@Karin"], known, [], rules())).toEqual(["#huset"]);
    expect(taggerFor(known, rules({ topics: "auto", people: "off" }))(text)).toEqual(["#huset"]);
    expect(suggestTags(text, [], known, [], rules({ topics: "off", people: "off" }))).toEqual([]);
  });
  it("always counts a tag that is written, spelled as before", () => {
    expect(taggerFor(known, rules({ people: "off", topics: "off" }))("Hej @karin #nytt")).toEqual(["@Karin", "#nytt"]);
  });
  it("follows the user's own", () => {
    const own = rules({ own: [{ id: "1", words: ["däck*", "besiktning"], tags: ["#bilen"], linkTo: null }] });
    expect(taggerFor(known, own)("Däcken är slitna")).toEqual(["#bilen"]);
    expect(taggerFor(known, own)("Besiktningen är bokad")).toEqual([]);
  });
  it("suggests what usually goes together, not what did once", () => {
    const notes = [note("a", ["#fartlek", "#idé"]), note("b", ["#fartlek", "#idé"]), note("c", ["#fartlek", "#bugg"])];
    expect(suggestTags("x", ["#fartlek"], [], notes, rules())).toEqual(["#idé"]);
  });
});

describe("everyday subjects", () => {
  const offered = (text: string, r = rules()) => suggestTags(text, [], [], [], r);
  it("are offered the first time they come up", () => {
    expect(offered("Sommardäcken är slitna")).toEqual(["#bilen"]);
    expect(offered("Diskmaskinen läcker igen")).toEqual(["#huset"]);
    expect(offered("Karin önskar sig en stekpanna")).toEqual(["#klappar"]);
    expect(offered("Hej på dig")).toEqual([]);
    expect(offered("Sommardäcken är slitna", rules({ topics: "off" }))).toEqual([]);
  });
  it("come with names that are new, but not places", () => {
    expect(offered("Fikade med Kristoffer i Umeå")).toEqual(["@Kristoffer"]);
    expect(offered("Pratade med Nils Holm")).toEqual(["@Nils Holm"]);
    expect(suggestTags("Sven ringde", [], ["@Sven Ek", "@Sven Holm"], [], rules())).toEqual(["@Sven Ek", "@Sven Holm"]);
    expect(offered("Hon flyttar till Umeå men ringde till Kristoffer")).toEqual(["@Kristoffer"]);
    expect(suggestTags("Karin och Kristoffers katt", ["@Karin"], known, [], rules())).toEqual([]);
    expect(offered("Fikade med Kristoffer", rules({ people: "off" }))).toEqual([]);
  });
  it("are never set by themselves", () => {
    expect(taggerFor([], rules({ topics: "auto" }))("Sommardäcken är slitna")).toEqual([]);
  });
});

describe("links", () => {
  const heap = [note("Karin säljer båten till våren", ["@Karin"], "boat"), note("Båtens motor läcker olja", ["#båten"], "motor"), note("Handla mat till helgen", [], "food"), note("Karin gillar kaffe", ["@Karin"], "coffee")];
  const mine = { id: "x", text: "Karin har fått ett bud på båten, säljer i vår", tags: ["@Karin"], links: [] };
  it("find notes about the same thing, the clear ones first", () => {
    expect(related(mine, heap).map((r) => [r.note.id, r.strong])).toEqual([["boat", true]]);
    expect(related({ ...mine, text: "Båten har en läcka i motorn", tags: [] }, heap).map((r) => r.note.id)).toEqual(["motor"]);
  });
  it("are set only for the clear ones, and only when wanted", () => {
    expect(autoLinks(mine, heap, rules())).toEqual(["boat"]);
    expect(autoLinks(mine, heap, rules({ links: "suggest" }))).toEqual([]);
    expect(autoLinks({ ...mine, links: ["boat"] }, heap, rules())).toEqual([]);
  });
  it("follow the user's own rule to a note that is still there", () => {
    const own = (linkTo: string) => rules({ links: "off", own: [{ id: "1", words: ["bud"], tags: [], linkTo }] });
    expect(autoLinks(mine, heap, own("food"))).toEqual(["food"]);
    expect(autoLinks(mine, heap, own("gone"))).toEqual([]);
  });
});

describe("new text", () => {
  it("has names and lists put right when the rules say so", () => {
    expect(polish("Kristofer ringde", known, rules({ names: "auto" }))).toBe("Kristoffer ringde");
    expect(polish("Kristofer ringde", known, rules())).toBe("Kristofer ringde");
    expect(polish("Packlista, tält och karta", known, rules())).toBe("Packlista\n- [ ] Tält\n- [ ] Karta");
    expect(polish("Packlista, tält och karta", known, rules({ lists: false }))).toBe("Packlista, tält och karta");
  });
  it("goes last, and as rows on a list", () => {
    expect(addText("Ett", "Två")).toBe("Ett\nTvå");
    expect(addText("", "Två")).toBe("Två");
    expect(addText("Handla\n- [x] Ost", "mjölk och bröd")).toBe("Handla\n- [x] Ost\n- [ ] Mjölk och bröd");
    expect(addText("Handla\n- [x] Ost", "mjölk, ägg och bröd")).toBe("Handla\n- [x] Ost\n- [ ] Mjölk\n- [ ] Ägg\n- [ ] Bröd");
  });
});

describe("mergeText", () => {
  it.each([
    ["nothing happened", "a", "ab", "a", "ab"], ["both added", "a", "a, mer", "a\nhört", "a, mer\nhört"], ["edited at the start", "hej", "Hej!", "hej\nhört", "Hej!\nhört"],
    ["written while waiting", "", "själv", "hört", "själv\nhört"], ["sent twice", "a", "ab", "ab", "ab"], ["sent twice, then added to", "a", "ab", "ab\nhört", "ab\nhört"], ["both changed", "abc", "abd", "xyz", "abd"], ["only theirs changed", "Kristofer", "Kristofer", "Kristoffer", "Kristoffer"], ["a space last", "a", "ab ", "ab", "ab "],
  ])("%s", (_, base, mine, theirs, out) => expect(mergeText(base, mine, theirs)).toBe(out));
});
