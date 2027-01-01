import type { Find } from "@/shared/api";
import type { Item } from "@/shared/items";
import { constellation } from "@/shared/texts";
import { longDate, text, times } from "../format";
import { lang, t } from "../i18n";
import { type Star, STARS } from "../sky/stars";

/** The farther off, the less is known of how far. */
const near = (ly: number) => (ly < 100 ? 1 : ly < 1000 ? 10 : 100);
const far = (ly: number) => (times(ly < 100 ? ly : Math.round(ly / near(ly)) * near(ly)));
function left(ly: number): string {
  const y = new Date().getFullYear() - ly, k = near(ly), r = Math.round(y / k) * k;
  return r < 1 ? t("star.bce") : t("star.year", { y: String(r) });
}
/** What is known about what was pressed, over the sky itself. */
export function SkyCard({ x, star, find, fresh, onRead, onClose, onGuess }: { x: Item | null; star: Star | null; find: Find | undefined; fresh: boolean; onRead: () => void; onClose: () => void; onGuess: () => void }) {
  const secret = !x && !!star?.item, s = star ?? (x?.kind === "star" ? STARS.find((q) => q.item === x.id) : undefined);
  const name = x ? text(x).name : secret ? t("star.secret") : star!.name!;
  const fact = (k: string, v: string) => <div><dt className="text-sm text-muted-foreground">{k}</dt><dd className="font-semibold">{v}</dd></div>;
  const button = "min-h-11 rounded-full px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring";
  return (
    <section aria-live="polite" className="mx-auto max-w-md rounded-card bg-background/90 p-4 backdrop-blur-sm">
      <div className="flex items-start gap-3">
        {s && !secret && <i className="mt-2.5 size-3 shrink-0 rounded-full" style={{ background: `var(--star-${s.tint})`, boxShadow: `0 0 14px 3px var(--star-${s.tint})` }} />}
        <h2 className="min-w-0 flex-1 text-2xl">{fresh && x ? t("item.lit", { name }) : name}</h2>
        <button type="button" aria-label={t("sky.close")} onClick={onClose} className="-mt-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"><svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      </div>
      <p className="mt-1 text-muted-foreground">{x ? text(x).what : t(secret ? "star.secretText" : "star.in", { con: constellation(star!.con!, lang) })}</p>
      {s?.ly && !secret && <dl className="mt-2.5 flex flex-wrap gap-x-6 gap-y-1">{fact(t("star.far"), t("star.ly", { n: far(s.ly) }))}{fact(t("star.left"), left(s.ly))}{fact(t("star.color"), t(`star.${s.tint}` as "star.0"))}</dl>}
      {(x || secret) && (
        <div className="mt-2.5 flex items-center justify-between gap-3">
          <span className="text-sm">{find && (find.place ? t("item.foundAt", { date: longDate(find.date), place: find.place }) : t("item.found", { date: longDate(find.date) }))}</span>
          <button type="button" onClick={x ? onRead : onGuess} className={`${button} shrink-0 bg-card`}>{t(x ? "item.read" : "star.find")}</button>
        </div>
      )}
    </section>
  );
}
