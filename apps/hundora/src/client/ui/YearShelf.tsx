import { cn } from "@homelab/ui";
import { t } from "../i18n";
import { spines } from "./cover";

/** A row holds six, with their titles. A goal too big for that gets thinner books, and more in a row. */
const rowOf = (n: number) => (n <= 24 ? 6 : n <= 60 ? 12 : 20);

/** The year as a shelf: the books that are there, and an empty place for each that isn't yet. On green. */
export function YearShelf({ titles, target }: { titles: string[]; target: number }) {
  const places = Math.max(target, titles.length);
  const per = rowOf(places);
  const books = spines(titles);
  const thin = per > 6;
  return (
    <div role="img" aria-label={t("goal.shelf", { count: titles.length, target })} className={cn("flex flex-col", thin ? "gap-2.5" : "gap-4")}>
      {Array.from({ length: Math.ceil(places / per) }, (_, row) => (
        <div key={row} className={cn("grid items-end border-mint px-1", thin ? "h-18 gap-[3px] border-b-6" : "h-38 gap-1.25 border-b-9")} style={{ gridTemplateColumns: `repeat(${per}, minmax(0, 1fr))` }}>
          {Array.from({ length: Math.min(per, places - row * per) }, (_, i) => {
            const b = books[row * per + i];
            if (!b) return <span key={i} className={cn("rounded-t-[3px] border-dashed border-mint", thin ? "h-12 border border-b-0" : "h-31 border-2 border-b-0")} />;
            const height = 118 + ((b.height - 142) % 25);
            // A green book would vanish against the green behind it.
            const [ground, ink] = b.ground === "var(--green)" ? ["#ffffff", "var(--dark)"] : [b.ground, b.ink];
            return <span key={i} className="flex items-center justify-center overflow-hidden rounded-t-[3px] py-1.5" style={{ height: thin ? height * 0.42 : height, background: ground, color: ink }}>
              {!thin && <span className="max-h-full overflow-hidden text-[0.9375rem] font-bold text-ellipsis whitespace-nowrap [writing-mode:vertical-rl]">{b.title}</span>}
            </span>;
          })}
        </div>
      ))}
    </div>
  );
}
