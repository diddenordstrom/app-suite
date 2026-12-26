import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { State } from "@/shared/api";
import { toThaw } from "@/shared/keeping";
import { isTreatDay } from "@/shared/planning";
import { nextStart, periodAt, periodDays, periodNow, takes, tripsOf } from "@/shared/trips";
import { addDays, isDay, today, weekNumber } from "@/shared/week";
import { setNote } from "../api";
import { BackIcon, NextIcon } from "../components/icons";
import { DayRow, DayText, MealRow } from "../components/MealRow";
import { Heading, IconLink, inkButton, outlineButton, Page, textButton, Title } from "../components/Page";
import { Sections } from "../components/Sections";
import { dayMonth, WEEKS } from "../format";
import { t, tn } from "../i18n";
import { act, problem } from "../store";
import { cn, ErrorText } from "../ui";

/** The weeks that are planned together. */
export function WeekPage({ state }: { state: State }) {
  const [params] = useSearchParams();
  const asked = params.get("v"), now = today();
  const [error, setError] = useState<string | null>(null);
  const period = isDay(asked) ? periodAt(state.periods, asked, state.prefs.weeks) : periodNow(state.periods, state.meals, now, state.prefs.weeks), { start, planned } = period;
  const days = periodDays(period), end = days.at(-1)!, next = nextStart(state.periods, now);
  const left = tripsOf(period).some((trip) => takes(state.meals, period, trip, now).length > 0);
  const clear = (day: string) => { setError(null); act(setNote(day, null)).catch((e: unknown) => setError(problem(e))); };
  const row = (day: string) => {
    const meals = state.meals.filter((m) => m.date === day), note = meals.length ? undefined : state.notes.find((n) => n.date === day), past = day < now;
    return (
      <DayRow key={day} day={day} now={day === now}>
        {meals.map((m) => { const r = state.recipes.find((x) => x.id === m.recipeId); return r && <MealRow key={m.id} meal={m} recipe={r} state={state} fixed={past} note={!past && [toThaw(m, r, state.prefs.frozen).length > 0 && !m.thawed && t("week.frozen"), m.sent && t("week.sent")].filter(Boolean).join(", ")} />; })}
        {note && <DayText action={<button type="button" className={textButton} onClick={() => clear(day)}>{t("meal.change")}</button>}>{t(`note.${note.kind}`)}</DayText>}
        {!meals.length && !note && <DayText action={!past && <Link to={`/veckan/${day}`} className={textButton}>{t("week.choose")}</Link>}>{past ? t("week.nothing") : isTreatDay(day) ? t("week.empty") : t("week.easy")}</DayText>}
      </DayRow>
    );
  };
  return (
    <Page>
      <Sections />
      <header className="my-4 flex items-end justify-between">
        <div><Title>{t("week.title")}</Title><p className="mt-1 text-muted-foreground">{t("week.span", { from: dayMonth(start), to: dayMonth(end) })}</p></div>
        <div className="-mr-3 flex">
          <IconLink to={`/veckan?v=${addDays(start, -1)}`} label={t("week.previous")}><BackIcon /></IconLink>
          <IconLink to={`/veckan?v=${addDays(end, 1)}`} label={t("week.next")}><NextIcon /></IconLink>
        </div>
      </header>
      <ErrorText>{error}</ErrorText>
      {WEEKS.slice(0, period.weeks).map((name, w) => <section key={name} className="mb-6"><Heading side={t("week.number", { n: weekNumber(days[w * 7]!) })}>{t(name)}</Heading><ol>{days.slice(w * 7, w * 7 + 7).map(row)}</ol></section>)}
      <div className="space-y-2.5">
        {left && <Link to={`/handla?v=${start}`} className={inkButton}>{t("week.shop")}</Link>}
        {!state.periods.some((p) => p.start === next) && <Link to="/planera" className={left ? outlineButton : inkButton}>{tn("plan.start", state.prefs.weeks)}</Link>}
        {planned && end >= now && <Link to={`/planera/resten?v=${start}`} className={cn(textButton, "w-full justify-center")}>{t("fill.title")}</Link>}
      </div>
    </Page>
  );
}
