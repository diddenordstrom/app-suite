import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { Meal, State } from "@/shared/api";
import { toThaw } from "@/shared/keeping";
import { isTreatDay, served } from "@/shared/planning";
import { goodsFor } from "@/shared/shopping";
import { nextStart, plannedWeeks, spanFor, takes, weekNow } from "@/shared/trips";
import { addDays, isDay, mondayOf, today, weekDays, weekNumber } from "@/shared/week";
import { clearWeek, removeMeal, restoreMeal, setNote } from "../api";
import { BackIcon, NextIcon } from "../components/icons";
import { DayRow, DayText, MealRow } from "../components/MealRow";
import { dishName, IconLink, inkButton, outlineButton, Page, textButton, Title } from "../components/Page";
import { Sections } from "../components/Sections";
import { dayName, upper } from "../format";
import { t } from "../i18n";
import { act, problem } from "../store";
import { cn, Dialog, DialogActions, ErrorText } from "../ui";

/** The menu of a week. */
export function WeekPage({ state }: { state: State }) {
  const [params] = useSearchParams(), navigate = useNavigate();
  const asked = params.get("v"), now = today();
  const [error, setError] = useState<string | null>(null);
  const start = isDay(asked) ? mondayOf(asked) : weekNow(state.periods, state.meals, now), weeks = plannedWeeks(state), planned = weeks.includes(start);
  const days = weekDays(start), end = days[6]!, next = !planned && start > now ? start : nextStart(weeks, now);
  const left = goodsFor(takes(state.meals, spanFor(state.meals, now, state.prefs.weeks), now), state.recipes, state.prefs).some((g) => !g.staple);
  const clear = (day: string) => { setError(null); act(setNote(day, null)).catch((e: unknown) => setError(problem(e))); };
  const [redoing, setRedoing] = useState(false), [busy, setBusy] = useState(false);
  // Swiped away: gone at once, and can be put back from where it was until another one goes.
  const [removed, setRemoved] = useState<Meal | null>(null), [saving, setSaving] = useState(false);
  const swipe = async (m: Meal) => {
    setRemoved(m); setSaving(true); setError(null);
    try { await act(removeMeal(m.id)); } catch (e) { setError(problem(e)); setRemoved(null); }
    setSaving(false);
  };
  const putBack = async (m: Meal) => {
    setSaving(true); setError(null);
    try { await act(restoreMeal(m)); setRemoved(null); } catch (e) { setError(problem(e)); }
    setSaving(false);
  };
  // Tonight's stays: it may be on the stove. It can be changed by itself.
  const ahead = state.meals.filter((m) => m.date > now && m.date >= start && m.date <= end);
  const redo = async () => {
    setBusy(true); setError(null);
    try { await act(clearWeek(start)); navigate(`/planera?v=${start}`); } catch (e) { setError(problem(e)); setBusy(false); setRedoing(false); }
  };
  const row = (day: string) => {
    const meals = served(day, state.meals, state.recipes).filter((x) => x.meal.id !== removed?.id), note = meals.length ? undefined : state.notes.find((n) => n.date === day), past = day < now;
    return (
      <DayRow key={day} day={day} now={day === now} more={!past && meals.length > 0 && `/veckan/${day}`}>
        {meals.map(({ meal: m, recipe: r }) => <MealRow key={m.id} meal={m} recipe={r} state={state} fixed={past} several={meals.length > 1} onSwipe={saving ? undefined : () => void swipe(m)} note={!past && [toThaw(m, r, state.prefs.frozen).length > 0 && !m.thawed && t("week.frozen"), m.sent && t("week.sent")].filter(Boolean).join(", ")} />)}
        {note && <DayText action={<button type="button" className={textButton} onClick={() => clear(day)}>{t("meal.change")}</button>}>{t(`note.${note.kind}`)}</DayText>}
        {!meals.length && !note && <DayText action={!past && <Link to={`/veckan/${day}`} className={textButton}>{t("week.choose")}</Link>}>{past ? t("week.nothing") : isTreatDay(day) ? t("week.empty") : t("week.easy")}</DayText>}
        {removed?.date === day && <div role="status"><DayText action={<button type="button" disabled={saving} className={textButton} onClick={() => void putBack(removed)}>{t("recipe.cookedUndo")}</button>}>{t("week.removed", { title: state.recipes.find((r) => r.id === removed.recipeId)?.title ?? "" })}</DayText></div>}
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
        {ahead.length > 0 && <button type="button" className={cn(textButton, "w-full justify-center")} onClick={() => setRedoing(true)}>{t("week.redo")}</button>}
      </div>
      <Dialog open={redoing} onClose={() => setRedoing(false)} title={t("week.redo")}>
        <p>{t("week.redoText")}</p>
        <ul className="my-3">{ahead.map((m) => <li key={m.id} className="border-t border-border py-2"><span className="block text-[0.95rem] text-muted-foreground">{upper(dayName(m.date))}</span><span className={dishName}>{state.recipes.find((r) => r.id === m.recipeId)?.title}</span></li>)}</ul>
        {ahead.some((m) => m.sent || m.freshSent) && <p className="text-muted-foreground text-pretty">{t("week.redoList")}</p>}
        <DialogActions><button type="button" disabled={busy} className={inkButton} onClick={() => void redo()}>{t("week.redoGo")}</button></DialogActions>
      </Dialog>
    </Page>
  );
}
