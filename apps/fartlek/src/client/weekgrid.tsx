import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, BusyButton, Card, CardTitle, ErrorText, cn } from "./ui";
import { useSave } from "./usesave";
import { locale, t, tn, WEEKDAY_LONG, WEEKDAY_SHORT } from "./i18n";
import { sportName, sportSoft } from "./sport";
import { TypeIcon } from "./typeicon";
import { WeekDaysEditor, weekDaysValid, weekOrder, type WeekDays } from "./weekdays";
import { fmtHours } from "@/shared/format";
import { weekGrid } from "@/shared/sportsettings";
import { triSports, type Settings } from "@/shared/types";

const list = (days: number[]) => {
  const s = new Intl.ListFormat(locale, { type: "conjunction" }).format(days.map((d) => WEEKDAY_LONG[d]));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** What the week adds up to beside running, and which days hold more than one session. */
export function weekSentence(v: WeekDays, sports: Settings["sports"], order: number[]): string {
  const g = weekGrid(v, triSports(sports));
  const of = (key: "two" | "three" | "many", is: (n: number) => boolean) => { const d = order.filter((x) => is(g.perDay[x])); return d.length ? [tn(`tri.settings.week.${key}`, d.length, { days: list(d) })] : []; };
  return [g.otherMin ? t("tri.settings.week.sum", { time: fmtHours(g.otherMin * 60) }) : t("tri.settings.week.onlyRun"), ...of("two", (n) => n === 2), ...of("three", (n) => n === 3), ...of("many", (n) => n > 3)].join(" ");
}

/** The whole week in one grid: sports over days, minutes in each cell and running as its icons. */
function Grid({ v, sports, order }: { v: WeekDays; sports: Settings["sports"]; order: number[] }) {
  const g = weekGrid(v, triSports(sports));
  const cell = "h-[30px] rounded-md p-0 text-center text-xs font-semibold tabular-nums";
  const none = <td className={cn(cell, "bg-muted/55")}><span className="sr-only">–</span></td>;
  return (
    <table className="-mx-1 w-[calc(100%+0.5rem)] table-fixed border-separate border-spacing-x-1 border-spacing-y-1.5">
      <caption className="sr-only">{t("tri.settings.week.title")}</caption>
      <thead>
        <tr>
          <td className="w-16" />
          {order.map((d) => <th key={d} scope="col" abbr={WEEKDAY_LONG[d]} className="p-0 text-xs font-normal text-muted-foreground"><span aria-hidden>{WEEKDAY_SHORT[d].slice(0, 2)}</span><span className="sr-only">{WEEKDAY_LONG[d]}</span></th>)}
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row" className="p-0 text-left text-[13px] font-medium">{sportName("run")}</th>
          {order.map((d) => <Fragment key={d}>{g.run[d] ? (
            <td className={cell} style={{ background: sportSoft("run") }}>
              <span className="flex justify-center"><TypeIcon icon={g.run[d] === "long" ? "long" : "run"} className="size-4 [&_path]:stroke-sport-run" /></span>
              <span className="sr-only">{t(g.run[d] === "long" ? "wd.long" : "tri.settings.week.runDay")}</span>
            </td>
          ) : none}</Fragment>)}
        </tr>
        {g.rows.map((r) => (
          <tr key={r.sport}>
            <th scope="row" className="p-0 text-left text-[13px] font-medium">{sportName(r.sport)}</th>
            {order.map((d) => <Fragment key={d}>{r.min[d] != null
              ? <td className={cell} style={{ background: sportSoft(r.sport) }}>{Number.isFinite(r.min[d]) ? r.min[d] : "–"}<span className="sr-only"> min</span></td> : none}</Fragment>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const KEYS = ["runDays", "longRunDay", "qualityDay", "gymDays", "crossDays", "gymMin", "doubles"] as const;
export const pickWeek = (s: Settings): WeekDays => Object.fromEntries(KEYS.map((k) => [k, s[k]])) as WeekDays;

/** "Din vecka" with more sports on (docs/decisions/fartlek-triathlon.md): the grid to look at, gym and other training to change here, each sport's days on its page. */
export function WeekCard() {
  const { settings, save, busy, error, saved } = useSave();
  const [v, setV] = useState(() => pickWeek(settings));
  const stored = JSON.stringify(pickWeek(settings));
  useEffect(() => setV(JSON.parse(stored) as WeekDays), [stored]);
  const order = weekOrder(settings.weekStart);
  return (
    <Card id="week" className="space-y-3">
      <div>
        <CardTitle className="mb-0">{t("tri.settings.week.title")}</CardTitle>
        <p className="text-xs text-muted-foreground">{t("tri.settings.week.sub")}</p>
      </div>
      <Grid v={v} sports={settings.sports} order={order} />
      <p className="text-[13px] leading-[18px] text-muted-foreground" role="status">{weekSentence(v, settings.sports, order)}</p>
      <WeekDaysEditor value={v} onChange={setV} weekStart={settings.weekStart} part="other" />
      <p className="flex flex-wrap items-center gap-x-4 text-[13px] text-muted-foreground">
        {t("tri.settings.week.edit")}
        {(["run", ...triSports(settings.sports)] as const).map((s) => <Link key={s} to={`/settings/${s === "run" ? "running" : s}`} className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">{sportName(s)}</Link>)}
      </p>
      <div className="flex items-center gap-3">
        <BusyButton busy={busy} className="h-11" disabled={!weekDaysValid(v)} onClick={() => void save(v)}>{t("common.save")}</BusyButton>
        {saved && <Badge tone="success">{t("common.saved")}</Badge>}
      </div>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
