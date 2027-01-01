import { itemOf } from "@/shared/items";
import { lightIndex } from "@/shared/light";
import { local, type Night } from "@/shared/night";
import { moonlit, type Rare, seenThrough, wantsDark } from "@/shared/rare";
import { clock, dayName } from "../format";
import { t } from "../i18n";
import { go } from "../nav";
import { Picture } from "./Picture";

/** First of all on the page, since it can't wait until tomorrow. */
export function RareCard({ r, night, ratio, lit, to }: { r: Rare; night: Night; ratio: number | null; lit: boolean; /** A darker place of one's own. */ to: string | null }) {
  const sun = r.item === "sol", clear = sun ? null : seenThrough(r, night), name = r.shower ? t(`rare.${r.shower}`) : sun ? t("rare.sun") : t(r.item === "aur" ? "rare.aurora" : r.total ? "rare.eclipse" : "rare.bite");
  const when = r.item === "met" ? t("rare.allNight", { at: clock(r.best) }) : t("rare.between", { from: clock(r.from), to: clock(r.to), at: clock(r.best) });
  return (
    <button type="button" onClick={() => go({ item: r.item })} className="mt-4 grid w-full grid-cols-[4rem_minmax(0,1fr)] items-start gap-3.5 rounded-card bg-card p-3 text-left outline-2 outline-signature focus-visible:outline-4">
      <Picture x={itemOf(r.item)!} lit={lit} className="size-16" />
      <span>
        <span className="text-sm font-semibold text-signature-foreground">{sun ? dayName(local(r.best).date) : t("rare.title")}</span>
        <b className="block font-display text-xl leading-tight font-normal">{name}</b>
        <span>{when}</span>
        {wantsDark(r, ratio === null ? null : lightIndex(ratio)) && <span className="block">{to ? t("spots.go", { name: to }) : t("rare.darker")}</span>}
        {r.item === "aur" && <span className="block">{t("rare.north")}</span>}
        {r.item === "met" && moonlit(night) && <span className="block">{t("rare.moon")}</span>}
        {sun ? <span className="block">{t("rare.glasses", { n: Math.round(r.part! * 10) * 10 })}</span> : !clear ? <span className="block text-muted-foreground">{t("station.cloudy")}</span> : night.known && (clear.from > r.from || clear.to < r.to) && <span className="block text-muted-foreground">{t("rare.clear", { from: clock(clear.from), to: clock(clear.to) })}</span>}
      </span>
    </button>
  );
}
