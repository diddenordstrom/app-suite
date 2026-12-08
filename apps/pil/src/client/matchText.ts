import type { MatchConfig } from "@/shared/api";
import { locale, t } from "./i18n";
import { daysAgo, shortDate } from "./statsFormat";

export const gameLabel = (game: MatchConfig["game"]): string => (game === "cricket" ? t("newMatch.cricket") : game);

/** "double out" for X01; null for Cricket. */
export const outText = (m: Pick<MatchConfig, "out">): string | null =>
  m.out ? t("stats.outLabel", { out: t(`newMatch.out.${m.out}`).toLowerCase() }) : null;

/** "i dag", "i går" or "2 dec". */
export function whenText(ts: number, now: number): string {
  const d = daysAgo(ts, now);
  return d === 0 ? t("stats.today") : d === 1 ? t("stats.yesterday") : shortDate(ts, now, locale);
}
