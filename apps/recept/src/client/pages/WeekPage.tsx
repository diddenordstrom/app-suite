import { useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { Meal, State } from "@/shared/api";
import { toThaw } from "@/shared/keeping";
import { averageOf, roundKcal } from "@/shared/nutrition";
import { isTreatDay, served, traded, tradesWith } from "@/shared/planning";
import { goodsFor } from "@/shared/shopping";
import { nextStart, plannedWeeks, spanFor, takes, weekNow } from "@/shared/trips";
import { addDays, isDay, mondayOf, today, weekDays, weekNumber } from "@/shared/week";
import { changeMeal, clearWeek, removeMeal, restoreMeal, setNote, tradeMeals } from "../api";
import { BackIcon, NextIcon } from "../components/icons";
import { DayRow, DayText, MealRow } from "../components/MealRow";
import { dishName, IconLink, inkButton, outlineButton, Page, textButton, Title } from "../components/Page";
import { Sections } from "../components/Sections";
import { useLift } from "../components/useLift";
import { dayName, upper, weekdayName } from "../format";
import { t } from "../i18n";
import * as patch from "../patches";
import { quick } from "../store";
import { cn, Dialog, DialogActions } from "../ui";

/** The menu of a week. */
export function WeekPage({ state }: { state: State }) {
  const [params] = useSearchParams(), navigate = useNavigate();
  const asked = params.get("v"), now = today();
  const start = isDay(asked) ? mondayOf(asked) : weekNow(state.periods, state.meals, now), weeks = plannedWeeks(state), planned = weeks.includes(start);
  const days = weekDays(start), end = days[6]!, next = !planned && start > now ? start : nextStart(weeks, now);
  const left = goodsFor(takes(state.meals, spanFor(state.meals, now, state.prefs.weeks), now), state.recipes, state.prefs).some((g) => !g.staple);
  const clear = (day: string) => void quick(() => setNote(day, null), patch.note(day, null));
  const [redoing, setRedoing] = useState(false);
  // Swiped away: gone at once, and can be put back from where it was until another one goes.
  const [removed, setRemoved] = useState<Meal | null>(null);
  const swipe = async (m: Meal) => { setRemoved(m); if ((await quick(() => removeMeal(m.id), patch.withoutMeal(m.id))) === null) setRemoved(null); };
  const putBack = (m: Meal) => { setRemoved(null); void quick(() => restoreMeal(m), patch.withMeal(state, m)); };
  // Dragged to another day.
  const list = useRef<HTMLOListElement>(null), all = state.meals;
  const drop = (id: number, day: string) => {
    const m = all.find((x) => x.id === id);
    if (!m) return;
    const other = tradesWith(m, day, all, state.recipes)?.meal;
    if (!other) return void quick(() => changeMeal(id, { date: day }), patch.meal(id, { date: day, course: null }));
    const [a, b] = traded(m, other);
    void quick(() => tradeMeals(id, other.id), patch.all(patch.meal(a.id, a), patch.meal(b.id, b)));
  };
  const average = averageOf(all.filter((m) => m.date >= start && m.date <= end), state.recipes);
  const { lifted, down } = useLift(list, (day) => day >= now, (id, day) => drop(id, day));
  /** What letting go would do. */
  const says = (m: Meal, day: string) => { const other = tradesWith(m, day, all, state.recipes); return other ? t("week.trades", { title: other.recipe.title }) : t("week.goesTo", { day: weekdayName(day) }); };
  // Tonight's stays: it may be on the stove. It can be changed by itself.
  const ahead = state.meals.filter((m) => m.date > now && m.date >= start && m.date <= end);
  const redo = () => { void quick(() => clearWeek(start), patch.emptied(start)); navigate(`/planera?v=${start}`); };
  const row = (day: string) => {
    const meals = served(day, all, state.recipes), note = meals.length ? undefined : state.notes.find((n) => n.date === day), past = day < now;
    return (
      <DayRow key={day} day={day} now={day === now} over={lifted?.over === day} more={!past && meals.length > 0 && `/veckan/${day}`}>
        {meals.map(({ meal: m, recipe: r }) => { const held = lifted?.id === m.id ? lifted : null; return (
          <div key={m.id} onPointerDown={past || m.id < 0 ? undefined : (e) => down(e, m.id, day)} className={cn("[-webkit-touch-callout:none]", held && "relative z-20 -mx-2.5 rounded-md bg-card px-2.5 shadow-xl ring-1 ring-border")} style={held ? { transform: `translateY(${held.dy}px) scale(1.02)` } : undefined}>
            {held?.over && <span className="absolute -top-8 left-0 z-10 max-w-full truncate rounded-md bg-signature px-2.5 py-1 text-[0.95rem] font-semibold text-background">{says(m, held.over)}</span>}
            <MealRow meal={m} recipe={r} state={state} fixed={past} several={meals.length > 1} onSwipe={m.id < 0 ? undefined : () => void swipe(m)} note={!past && [toThaw(m, r, state.prefs.frozen).length > 0 && !m.thawed && t("week.frozen"), m.sent && t("week.sent")].filter(Boolean).join(", ")} />
          </div>
        ); })}
        {note && <DayText action={<button type="button" className={textButton} onClick={() => clear(day)}>{t("meal.change")}</button>}>{t(`note.${note.kind}`)}</DayText>}
        {!meals.length && !note && <DayText action={!past && <Link to={`/veckan/${day}`} className={textButton}>{t("week.choose")}</Link>}>{past ? t("week.nothing") : isTreatDay(day) ? t("week.empty") : t("week.easy")}</DayText>}
        {removed?.date === day && <div role="status"><DayText action={<button type="button" className={textButton} onClick={() => putBack(removed)}>{t("recipe.cookedUndo")}</button>}>{t("week.removed", { title: state.recipes.find((r) => r.id === removed.recipeId)?.title ?? "" })}</DayText></div>}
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
      {average && <p className="-mt-2 mb-4 text-muted-foreground">{t("nutrition.week", { kcal: roundKcal(average.kcal), protein: Math.round(average.protein) })}{average.counted < average.of && ` ${t("nutrition.weekSome", { n: average.counted, of: average.of })}`}</p>}
      <ol ref={list} className="mb-5 border-t-2 border-foreground">{days.map(row)}</ol>
      <div className="space-y-2.5">
        {left && <Link to="/handla" className={inkButton}>{t("week.shop")}</Link>}
        <Link to={`/planera?v=${next}`} className={left ? outlineButton : inkButton}>{t("plan.start", { n: weekNumber(next) })}</Link>
        {planned && end >= now && <Link to={`/planera/resten?v=${start}`} className={cn(textButton, "w-full justify-center")}>{t("fill.title")}</Link>}
        {ahead.length > 0 && <button type="button" className={cn(textButton, "w-full justify-center")} onClick={() => setRedoing(true)}>{t("week.redo")}</button>}
      </div>
      <Dialog open={redoing} onClose={() => setRedoing(false)} title={t("week.redo")}>
        <p>{t("week.redoText")}</p>
        <ul className="my-3">{ahead.map((m) => <li key={m.id} className="border-t border-border py-2"><span className="block text-[0.95rem] text-muted-foreground">{upper(dayName(m.date))}</span><span className={dishName}>{state.recipes.find((r) => r.id === m.recipeId)?.title}</span></li>)}</ul>
        {ahead.some((m) => m.sent || m.freshSent) && <p className="text-muted-foreground text-pretty">{t("week.redoList")}</p>}
        <DialogActions><button type="button" className={inkButton} onClick={redo}>{t("week.redoGo")}</button></DialogActions>
      </Dialog>
    </Page>
  );
}
