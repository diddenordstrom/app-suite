/** What the quick log and the ritual share: pulling out bookmarks, the line, the shelf. */
import type { ReactNode } from "react";
import { cn } from "@homelab/ui";
import { LINE_MAX, type Ending, type Opened } from "@/shared/api";
import { inWords, list, nameIn, t, tn, type MsgKey } from "../i18n";
import { spines } from "./cover";
import { YearShelf } from "./YearShelf";

export const ratingWord = (r: number) => t(`rating.word.${r}` as MsgKey);

/** Five bookmarks to pull out. A second tap on the same one pushes it halfway back. */
export function PullBookmarks({ rating, onPick, height, idle }: { rating: number; onPick: (r: number) => void; height: number; idle: string }) {
  return (
    <div role="group" aria-label={t("log.rating")} className="grid grid-cols-5 gap-3 px-2.5">
      {[1, 2, 3, 4, 5].map((n) => {
        const length = rating >= n * 2 ? "100%" : rating === n * 2 - 1 ? "60%" : "27%";
        return (
          <button key={n} type="button" aria-label={t("rating.of", { n })} aria-pressed={Math.ceil(rating / 2) === n} onClick={() => onPick(rating === n * 2 ? n * 2 - 1 : n * 2)} className="relative" style={{ height }}>
            <span className="absolute inset-x-0 top-0" style={{ height: length, background: rating >= n * 2 - 1 ? "var(--orange)" : idle, clipPath: "polygon(0 0, 100% 0, 100% 100%, 50% calc(100% - 15px), 0 100%)", transition: "height 320ms cubic-bezier(0.3, 1.5, 0.5, 1), background-color 200ms" }} />
          </button>
        );
      })}
    </div>
  );
}

export function LineField({ id, line, onChange, className }: { id: string; line: string; onChange: (l: string) => void; className?: string }) {
  return <textarea id={id} value={line} maxLength={LINE_MAX} rows={3} onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))} placeholder={t("log.placeholder")} className={cn("field", className)} />;
}

export function Spoils({ on, onFlip }: { on: boolean; onFlip: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={onFlip} className="flex min-h-12 items-center gap-3 text-left">
      <svg width="26" height="31" viewBox="0 0 10 12" aria-hidden className="shrink-0">
        {on ? <><path d="M0 0h5.4L10 4.6V12H0z" fill="currentColor" /><path d="M2.4 7.2l2 2 3.4-4" stroke="var(--tone)" strokeWidth="1.3" fill="none" /></> : <path d="M.6.6h8.8v10.8H.6z" fill="none" stroke="currentColor" strokeWidth="1.1" />}
      </svg>
      <span>{t("log.spoils")}</span>
    </button>
  );
}

export const openedText = (o: Opened) => tn("log.openedBy", o.count, { names: list(o.people.map(nameIn)), n: inWords(o.count) });

const SMALL = { fontSize: "0.9375rem" };
type S = ReturnType<typeof spines>[number];
function Spine({ spine: s }: { spine: S }) {
  // The shelf stands against green, where a green book would vanish.
  const [ground, ink] = s.ground === "var(--green)" ? ["#ffffff", "var(--dark)"] : [s.ground, s.ink];
  return (
    <div className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-t-[3px] px-0.5 py-2")} style={{ width: s.width, height: Math.min(s.height, 176), background: ground, color: ink }}>
      <span className="max-h-full overflow-hidden font-bold text-ellipsis whitespace-nowrap [writing-mode:vertical-rl]" style={SMALL}>{s.title}</span>
    </div>
  );
}

/** The books already on the shelf, with room for the new one after the second. */
export function BooksBeside({ titles, children }: { titles: string[]; children: ReactNode }) {
  const row = spines(titles).map((s) => <Spine key={s.title} spine={s} />);
  return <div className="flex items-end justify-center gap-1 border-b-10 border-mint">{row.slice(0, 2)}{children}{row.slice(2, 5)}</div>;
}

/** The bookmarks that stick up from a finished book. */
export const Ribbons = ({ rating }: { rating: number }) => (
  <>{[1, 2, 3, 4, 5].filter((n) => rating >= n * 2 - 1).map((n) => {
    const whole = rating >= n * 2;
    return <span key={n} aria-hidden className="absolute w-[7px] bg-pink" style={{ left: n * 9 - 4, top: whole ? -20 : -10, height: whole ? 22 : 12 }} />;
  })}</>
);

export function BigSpine({ title, rating }: { title: string; rating: number }) {
  return (
    <>
      <Ribbons rating={rating} />
      <span className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-t-[3px] bg-orange py-2 text-dark"><span className="max-h-full overflow-hidden text-lg font-bold text-ellipsis whitespace-nowrap [writing-mode:vertical-rl]">{title}</span></span>
    </>
  );
}

/** The book in its place on the year's shelf, for someone who has one. */
export const InTheYear = ({ year: { year, target, titles } }: { year: NonNullable<Ending["year"]> }) => (
  <div className="flex flex-col gap-3">
    <p className="flex items-baseline gap-2.5"><b className="text-3xl tracking-[-0.04em]">{t("goal.ofBooks", { count: titles.length, target })}</b>{t("goal.booksYear", { year })}</p>
    <YearShelf titles={titles} target={target} />
    {titles.length >= target && <b>{t("goal.full")}</b>}
  </div>
);
