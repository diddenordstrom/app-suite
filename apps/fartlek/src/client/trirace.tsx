import { TRI_LEGS } from "../shared/trirace";
import { fmtClock } from "../shared/format";
import type { RaceLegs } from "../shared/types";
import { t } from "./i18n";
import { useFmt } from "./prefs";
import { SportIcon, sportName, sportText } from "./sport";

/*
 * A triathlon's legs as the race list, Home and the plan say them: distances and times, never a prediction.
 */

/** A leg's distance: swum in metres, ridden and run in the runner's unit. */
export function useLegDistance() {
  const fmt = useFmt();
  return (leg: (typeof TRI_LEGS)[number], m: number) => (leg === "swim" ? fmt.metres(m) : fmt.dist(m / 1000, Number.isInteger(fmt.distNum(m / 1000)) ? 0 : 1));
}

/** `1 500 m · 40 km · 10 km`, for places with room for one line. */
export function useLegsText() {
  const dist = useLegDistance();
  return (legs: RaceLegs) => TRI_LEGS.map((k) => `${sportName(k)} ${dist(k, legs[k].m)}`).join(" · ");
}

/** One row per leg with its distance and the time given for it, goal or result. */
export function TriLegs({ legs, of = "goal" }: { legs: RaceLegs; of?: "goal" | "result" }) {
  const dist = useLegDistance(), by = of === "goal" ? legs : legs.results;
  // The legs and this are the total beside them.
  const change = (by?.t1 ?? 0) + (by?.t2 ?? 0);
  return (
    <ul className="space-y-0.5 text-xs tabular-nums">
      {TRI_LEGS.map((k) => {
        const s = of === "goal" ? legs[k].goalS : legs.results?.[k];
        return (
          <li key={k} className="flex items-center gap-1.5">
            <span className="flex shrink-0" style={{ color: sportText(k) }}><SportIcon sport={k} /></span>
            <span className="sr-only">{sportName(k)}</span>
            <span>{dist(k, legs[k].m)}</span>
            {s != null && <span className="text-muted-foreground">· {of === "goal" ? t("races.goal", { time: fmtClock(s) }) : fmtClock(s)}</span>}
          </li>
        );
      })}
      {change > 0 && <li>{t("tri.races.transitions", { time: fmtClock(change) })}</li>}
    </ul>
  );
}
