import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { State } from "@/shared/api";
import { toThaw } from "@/shared/keeping";
import { isTreatDay } from "@/shared/planning";
import { goodsFor } from "@/shared/shopping";
import { nextStart, spanFor, takes, weekNow } from "@/shared/trips";
import { addDays, isDay, mondayOf, today, weekDays, weekNumber } from "@/shared/week";
import { setNote } from "../api";
import { BackIcon, NextIcon } from "../components/icons";
import { DayRow, DayText, MealRow } from "../components/MealRow";
import { IconLink, inkButton, outlineButton, Page, textButton, Title } from "../components/Page";
import { Sections } from "../components/Sections";
import { t } from "../i18n";
import { act, problem } from "../store";
import { cn, ErrorText } from "../ui";

/** The menu of a week. */
export function WeekPage({ state }: { state: State }) {
  const [params] = useSearchParams();
  const asked = params.get("v"), now = today();
  const [error, setError] = useState<string | null>(null);
  const start = isDay(asked) ? mondayOf(asked) : weekNow(state.periods, state.meals, now), planned = state.periods.includes(start);
  const days = weekDays(start), end = days[6]!, next = !planned && start > now ? start : nextStart(state.periods, now);
  const left = goodsFor(takes(state.meals, spanFor(state.meals, now, state.prefs.weeks), now), state.recipes, state.prefs).some((g) => !g.staple);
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
        <Title>{t("week.menu", { n: weekNumber(start) })}</Title>
        <div className="-mr-3 flex">
          <IconLink to={`/veckan?v=${addDays(start, -1)}`} label={t("week.previous")}><BackIcon /></IconLink>
          <IconLink to={`/veckan?v=${addDays(end, 1)}`} label={t("week.next")}><NextIcon /></IconLink>
        </div>
      </header>
      <ErrorText>{error}</ErrorText>
      <ol className="mb-5 border-t-2 border-foreground">{days.map(row)}</ol>
      <div className="space-y-2.5">
        {left && <Link to="/handla" className={inkButton}>{t("week.shop")}</Link>}
        <Link to={`/planera?v=${next}`} className={left ? outlineButton : inkButton}>{t("plan.start", { n: weekNumber(next) })}</Link>
        {planned && end >= now && <Link to={`/planera/resten?v=${start}`} className={cn(textButton, "w-full justify-center")}>{t("fill.title")}</Link>}
      </div>
    </Page>
  );
}
