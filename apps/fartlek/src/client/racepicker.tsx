import { useState } from "react";
import { Input, cn } from "./ui";
import { locale, t } from "./i18n";
import { useFmt } from "./prefs";
import { fmtDay } from "./bits";
import { findRaces, type CatalogRace } from "@/shared/racecatalog";
import type { ISODate } from "@/shared/dates";

export interface PickedRace { name: string; distanceKm: number; date: ISODate | null; url?: string }

const monthName = (m: number) => new Date(Date.UTC(2000, m - 1, 1)).toLocaleDateString(locale, { month: "long", timeZone: "UTC" });

/**
 * Search the classic races (shared/racecatalog.ts) and pick one: its name, distance and next date fill the form, which
 * stays editable. A race whose next date isn't out comes without a date.
 */
export function RacePicker({ today, onPick }: { today: ISODate; onPick: (r: PickedRace) => void }) {
  const fmt = useFmt();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<{ race: CatalogRace; date: ISODate | null } | null>(null);
  const hits = findRaces(q, today);
  return (
    <div className="space-y-2">
      <Input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPicked(null); }} placeholder={t("rc.search")} aria-label={t("rc.search")} />
      {!picked && hits.length > 0 && (
        <ul className="grid gap-1.5">
          {hits.map(({ race, date }) => (
            <li key={race.id}>
              <button type="button" onClick={() => { setPicked({ race, date }); setQ(race.name); onPick({ name: race.name, distanceKm: race.distanceKm, date, url: race.url }); }}
                className={cn("flex w-full items-baseline justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-left text-sm hover:bg-accent")}>
                <span><span className="font-medium">{race.name}</span> <span className="text-muted-foreground">· {fmt.dist(race.distanceKm, 1)}</span></span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {date ? fmtDay(date, { day: "numeric", month: "short", year: "numeric" }) : t("rc.usually", { month: monthName(race.month) })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!picked && q.trim() && hits.length === 0 && <p className="text-xs text-muted-foreground">{t("rc.none")}</p>}
      {picked && (
        <p className="text-xs text-muted-foreground">
          {picked.date ? t("rc.checkDate") : t("rc.noDate")}
          {picked.race.url && <> <a href={picked.race.url} target="_blank" rel="noreferrer" className="underline">{t("rc.site")} ↗</a></>}
        </p>
      )}
    </div>
  );
}
