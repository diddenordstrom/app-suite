/** How far a book reaches: one place for each in the club, filled by what the library has in today and by the club's own. */
import type { LibraryAnswer, Reach } from "@/shared/api";
import { useQuery } from "../api";
import { inWords, list, t, tn, upper } from "../i18n";
import { useLibraryAnswer, useMyLibrary } from "./library";

type Place = "library" | "club" | "missing";
export const PlaceIcon = ({ is, small }: { is: Place; small?: boolean }) => (
  <svg width={small ? 15 : 30} height={small ? 18 : 36} viewBox="0 0 10 12" aria-hidden className="shrink-0">
    <path d="M1 1h4.6L9 4.4V11H1z" {...(is === "missing" ? { fill: "none", stroke: "var(--muted-foreground)", strokeWidth: 0.8, strokeDasharray: "1.5 1.1" } : { fill: is === "library" ? "var(--stamp-green)" : "var(--club-place)" })} />
  </svg>
);

/** The club's copies are sure, so they count first; the library fills what is left. */
export function placesFor(reach: Reach, answer: LibraryAnswer | null | undefined) {
  const club = Math.min(reach.copies.length, reach.members);
  const library = Math.min(answer?.found?.in ?? 0, reach.members - club);
  return { club, library, missing: reach.members - club - library };
}

export function useReach(clubId: number, bookId: number) {
  const { data: reach } = useQuery<Reach>(`/clubs/${clubId}/reach/${bookId}`);
  const answer = useLibraryAnswer(bookId, !!useMyLibrary());
  return { reach, answer };
}

export function Places({ clubId, bookId }: { clubId: number; bookId: number }) {
  const { reach, answer } = useReach(clubId, bookId);
  if (!reach) return <span className="block h-9" />;
  const p = placesFor(reach, answer);
  const row = (["library", "club", "missing"] as const).flatMap((is) => Array.from({ length: p[is] }, () => is));
  return <span role="img" aria-label={t("reach.label", p)} className="flex flex-wrap gap-1">{row.map((is, i) => <PlaceIcon key={i} is={is} />)}</span>;
}

/** "Räcker till fyra. Tre inne, tre utlånade. Noor har en egen." */
export function ReachText({ clubId, bookId }: { clubId: number; bookId: number }) {
  const { reach, answer } = useReach(clubId, bookId);
  if (!reach) return null;
  const p = placesFor(reach, answer);
  const enough = p.club + p.library;
  const f = answer?.found;
  const [swe, eng] = (["swe", "eng"] as const).map((l) => f?.languages.find((x) => x.language === l)?.in ?? 0);
  const inside = f && f.in > 0 && [swe && eng ? t("reach.langs", { swe: inWords(swe), eng: inWords(eng) }) : t("reach.in", { n: inWords(f.in) }), f.stored > 0 && t("reach.stored", { n: inWords(f.stored) })];
  const out = f && f.out > 0 && (f.out === 1 ? t("reach.outOne") : t("reach.out", { n: inWords(f.out) }));
  const said = [...(inside || []), out].filter(Boolean).join(", ");
  return (
    <span><b>{enough >= reach.members ? t("reach.all") : enough ? t("reach.enough", { n: inWords(enough) }) : t("reach.nobody")}</b>{said && ` ${upper(said)}.`}{reach.copies.length > 0 && ` ${tn("reach.own", reach.copies.length, { names: list(reach.copies.map((c) => c.name)) })}`}</span>
  );
}
