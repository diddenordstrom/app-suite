/** The words of the draft, and which cards come first. Kept apart from the page so that it can be tried by itself. */
import { TROPES, type Fact, type SeenTrope, type Thoughts, type Trope } from "@/shared/api";
import { list, t, tn } from "../i18n";

/** So many at a time: all of them would be a chore. */
export const HAND = 8;
/** Mixed, and the same each time for a book. What something is known of is in the first hand, but not on top of it. */
export function dealFor(bookId: number, facts: Fact[]): Trope[] {
  let seed = bookId * 7919 + 17;
  const next = () => { seed = (seed * 48271) % 2147483647; return seed; };
  const mixed = TROPES.map((trope) => ({ trope, at: next() })).sort((a, b) => a.at - b.at).map((x) => x.trope);
  const known = new Set(facts.flatMap((f) => f.trope ?? []));
  const first = [...mixed.filter((x) => known.has(x)), ...mixed.filter((x) => !known.has(x))].slice(0, HAND);
  return [...mixed.filter((x) => first.includes(x)), ...mixed.filter((x) => !first.includes(x))];
}

const small = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const bare = (s: string) => s.trim().replace(/[\s.,…]+$/, "");
export function draftOf(title: string, { seen, felt, because, example }: Pick<Thoughts, "seen" | "felt" | "because" | "example">): string {
  const names = (turned: boolean) => seen.filter((s: SeenTrope) => s.turned === turned).map((s) => small(t(`trope.${s.trope}`)));
  const [follows, turns] = [names(false), names(true)];
  const said = [
    follows.length > 0 && tn("think.sum.follow", follows.length, { title, list: list(follows) }),
    turns.length > 0 && (follows.length ? tn("think.sum.but", turns.length, { list: list(turns) }) : tn("think.sum.turn", turns.length, { title, list: list(turns) })),
  ].filter(Boolean);
  // Whatever they wrote is there, also when they left out the first part.
  const parts = [["think.sum.felt", felt], ["think.sum.because", because], ["think.sum.example", example]] as const;
  const opinion = parts.filter(([, s]) => bare(s)).map(([key, s]) => t(key, { what: bare(s) })).join(", ");
  return [...said, ...(opinion ? [`${opinion.charAt(0).toUpperCase()}${opinion.slice(1)}.`] : [])].join(" ");
}
