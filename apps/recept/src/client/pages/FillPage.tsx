import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { State } from "@/shared/api";
import { ideasFor, isTreatDay, served, servingsFor } from "@/shared/planning";
import { MAX_WEEKS } from "@/shared/trips";
import { addDays, isDay, mondayOf, today, weekDays, weekNumber } from "@/shared/week";
import { addMeal, setNote } from "../api";
import { DayRow, DayText, MealRow } from "../components/MealRow";
import { Back, Heading, inkButton, Page, smallButton, textButton, Title } from "../components/Page";
import { t } from "../i18n";
import { act, problem } from "../store";
import { cn, ErrorText } from "../ui";

/** The last step of the plan: only the days that have no dish from it. All of them can be left as they are. */
export function FillPage({ state }: { state: State }) {
  const [params] = useSearchParams();
  const asked = params.get("v"), now = today();
  const start = mondayOf(isDay(asked) ? asked : now), weeks = Math.min(MAX_WEEKS, Math.max(1, Number(params.get("antal")) || 1)), mondays = Array.from({ length: weeks }, (_, w) => addDays(start, w * 7));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const days = mondays.flatMap(weekDays).filter((d) => d >= now);
  const dinner = (d: string) => served(d, state.meals, state.recipes);
  // Weekdays that get a dish here go away from the page, so those are the ones that had none when it was opened.
  const [open] = useState(() => days.filter((d) => isTreatDay(d) || !dinner(d).length));
  const run = async (what: Promise<unknown>) => { setBusy(true); setError(null); try { await act(what); } catch (e) { setError(problem(e)); } setBusy(false); };
  const suggest = (day: string) => {
    const r = ideasFor(state.recipes, state.meals, now, { day, late: day >= addDays(start, 7) }, [], state.prefs)[0];
    if (r) void run(addMeal({ recipeId: r.id, date: day, servings: servingsFor(day, state.prefs, []) })); else setError(t("plan.noMore"));
  };
  const own = (day: string) => `/veckan/${day}?resten=${start}&antal=${weeks}`;
  const row = (day: string) => {
    const meals = dinner(day), note = meals.length ? undefined : state.notes.find((n) => n.date === day), asks = !meals.length && !note && isTreatDay(day);
    return (
      <DayRow key={day} day={day} now={day === now} lit={asks} more={meals.length > 0 && own(day)}>
        {meals.map(({ meal: m, recipe: r }) => <MealRow key={m.id} meal={m} recipe={r} state={state} several={meals.length > 1} />)}
        {note && <DayText action={<button type="button" disabled={busy} className={textButton} onClick={() => void run(setNote(day, null))}>{t("meal.change")}</button>}>{t(`note.${note.kind}`)}</DayText>}
        {asks && (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className={smallButton} onClick={() => suggest(day)}>{t("fill.suggest")}</button>
            <Link to={own(day)} className={smallButton}>{t("fill.own")}</Link>
            <button type="button" disabled={busy} className={smallButton} onClick={() => void run(setNote(day, "out"))}>{t("fill.out")}</button>
          </div>
        )}
        {!meals.length && !note && !isTreatDay(day) && <DayText action={<Link to={own(day)} className={textButton}>{t("week.choose")}</Link>}>{t("week.easy")}</DayText>}
      </DayRow>
    );
  };
  return (
    <Page>
      <div><Back to="/veckan" /></div>
      <Title className="mt-2">{t("fill.title")}</Title>
      <p className="mt-2 mb-5 text-muted-foreground text-pretty">{t("fill.text")}</p>
      <ErrorText>{error}</ErrorText>
      {mondays.map((monday) => { const week = open.filter((d) => mondayOf(d) === monday); return week.length > 0 && <section key={monday} className="mb-6"><Heading>{t("week.number", { n: weekNumber(monday) })}</Heading><ol className="mt-1.5">{week.map(row)}</ol></section>; })}
      <Link to="/handla" className={inkButton}>{t("fill.done")}</Link>
      <Link to={`/veckan?v=${start}`} className={cn(textButton, "mt-1 w-full justify-center")}>{t("fill.all")}</Link>
    </Page>
  );
}
