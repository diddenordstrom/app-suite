import { useState } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../http";
import { useSave } from "../usesave";
import { Badge, Button, Card, ErrorText } from "../ui";
import { PageTitle } from "../pagetitle";
import { TypeIcon, type IconKey } from "../typeicon";
import { sportPath } from "./SportSettings";
import { locale, t } from "../i18n";
import { isSwimrunType, SPORT_CHOICES, SPORT_NEEDS, withNeeds, type Activity, type SportChoice } from "@/shared/types";

/*
 * `/settings/sports`, "Mina sporter" (docs/decisions/fartlek-swimrun.md): what the runner does beside running. Only what is
 * picked is a choice in the plan. A choice that needs others says so before the press; turning something off removes nothing.
 */

const ICON: Record<SportChoice | "run", IconKey> = { run: "run", bike: "ride", swim: "pool", swimrun: "swimrun", tri: "race" };
const name = (s: SportChoice | "run") => (s === "tri" ? t("tri.races.tri") : t(`tri.sport.${s}`));
const list = (s: SportChoice[]) => new Intl.ListFormat(locale, { type: "conjunction" }).format(s.map((x) => name(x).toLocaleLowerCase(locale)));

export function MySportsPage() {
  const { settings, save, busy, error } = useSave();
  const picked = settings.sports;
  // What the last press turned off, so it can be taken back.
  const [off, setOff] = useState<{ before: SportChoice[]; gone: SportChoice[] } | null>(null);
  const history = useApi<{ items: Activity[] }>(picked.includes("swimrun") ? null : "/activities?limit=200").data;
  const had = !!history?.items.some((a) => isSwimrunType(a.typeKey));
  const dependents = (s: SportChoice) => picked.filter((x) => SPORT_NEEDS[x].includes(s));
  const turnOn = (s: SportChoice) => { setOff(null); void save({ sports: withNeeds([...picked, s]) }); };
  const turnOff = (s: SportChoice) => {
    const gone = [s, ...dependents(s)];
    setOff({ before: picked, gone });
    void save({ sports: picked.filter((x) => !gone.includes(x)) });
  };

  const row = (s: SportChoice | "run") => {
    const on = s === "run" || picked.includes(s);
    const also = s === "run" ? [] : on ? dependents(s) : SPORT_NEEDS[s].filter((x) => !picked.includes(x));
    return (
      <li key={s} className="flex items-start gap-3 border-t border-border py-3 first:border-t-0">
        <TypeIcon icon={ICON[s]} className="mt-0.5 size-6" />
        <div className="min-w-0 flex-1">
          <h2 className="font-medium">{name(s)}</h2>
          <p className="text-sm text-muted-foreground">{t(`mysports.${s}`)}</p>
          {also.length > 0 && <p className="text-[13px] text-muted-foreground">{t(on ? "mysports.alsoOff" : "mysports.alsoOn", { sports: list(also) })}</p>}
          {s === "swimrun" && !on && had && <p className="text-[13px] text-muted-foreground">{t("mysports.history")}</p>}
          {on && (s === "bike" || s === "swim") && <Link to={sportPath(s)} className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">{t("mysports.open", { sport: name(s) })}</Link>}
        </div>
        {s === "run" ? <Badge tone="success">{t("mysports.always")}</Badge> : (
          <label className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-md hover:bg-accent">
            <input type="checkbox" className="size-5 accent-primary" checked={on} disabled={busy} aria-label={t("mysports.use", { sport: name(s) })} onChange={() => (on ? turnOff(s) : turnOn(s))} />
          </label>
        )}
      </li>
    );
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageTitle back={{ to: "/settings", label: t("settings.title") }} title={t("mysports.title")} />
      <p className="text-sm text-muted-foreground">{t("mysports.intro")}</p>
      <Card><ul>{(["run", ...SPORT_CHOICES] as const).map(row)}</ul></Card>
      <div role="status" className="text-sm">
        {off && !busy && (
          <p className="flex flex-wrap items-center gap-3 rounded-inset bg-muted px-3 py-2">
            {t("mysports.turnedOff", { sports: list(off.gone) })}
            <Button variant="outline" className="h-11" onClick={() => { setOff(null); void save({ sports: off.before }); }}>{t("mysports.undo")}</Button>
          </p>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      <p className="rounded-inset bg-muted px-3 py-2.5 text-[13px] leading-[18px] text-muted-foreground">{t("tri.settings.more.run")}</p>
    </div>
  );
}
