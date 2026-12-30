/**
 * What is known of a book that is worth holding one's own view against. Written and checked by hand, each with where it
 * was read: a book that isn't here has none, and nothing is made up for it. Nothing here says how a book ends.
 */
import { bookKey } from "../shared/bookkey";
import type { Fact } from "../shared/api";

const DUNE: Fact[] = [
  {
    trope: "chosen", sure: "known", title: null,
    text: { sv: "Frank Herbert sa 1979 att poängen med hans första tre böcker är ”beware of heroes”: akta dig för hjältar, och lita hellre på ditt eget omdöme.", en: "In 1979 Frank Herbert said that the bottom line of his first three books is \"beware of heroes\": rather rely on your own judgment." },
    source: { name: { sv: "Wikipedia om Paul Atreides", en: "Wikipedia on Paul Atreides" }, url: "https://en.wikipedia.org/wiki/Paul_Atreides" },
  },
  {
    trope: "traitor", sure: "reading", title: null,
    text: { sv: "Boken säger tidigt vem det är. Då väntar man på det i stället för att bli överraskad. Blir det bättre eller sämre av det?", en: "The book says early who it is. One waits for it instead of being surprised. Is it better or worse for that?" },
    source: null,
  },
  {
    trope: null, sure: "disputed", title: { sv: "Dune och Star Wars", en: "Dune and Star Wars" },
    text: { sv: "Herbert räknade upp 16 likheter mellan boken och filmen. George Lucas har enligt artikeln aldrig sagt öppet att han lånade. Vad skulle räcka som bevis för dig?", en: "Herbert counted 16 points of identity between the book and the film. According to the article George Lucas has never acknowledged it in public. What would be proof enough for you?" },
    source: { name: { sv: "The Week om likheterna", en: "The Week on the likenesses" }, url: "https://theweek.com/culture-life/star-wars-ripped-off-dune" },
  },
];
const FACTS = new Map([[bookKey("Dune", "Frank Herbert"), DUNE], [bookKey("Arrakis", "Frank Herbert"), DUNE]]);
export const factsFor = (key: string): Fact[] => FACTS.get(key) ?? [];
