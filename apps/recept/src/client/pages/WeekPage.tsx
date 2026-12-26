import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Meal, State } from "@/shared/api";
import { suggestDays } from "@/shared/recipes";
import { toShop } from "@/shared/shopping";
import { addDays, isDay, mondayOf, today, weekDays, weekNumber } from "@/shared/week";
import { addMeal, moveMeal, removeMeal, setNote } from "../api";
import { DayList } from "../components/DayList";
import { BackIcon, CloseIcon, MoveIcon, NextIcon } from "../components/icons";
import { dishName, IconAction, IconLink, inkButton, Page, textButton, Title } from "../components/Page";
import { Sections } from "../components/Sections";
import { dayMonth, shortWeekday } from "../format";
import { t, tn } from "../i18n";
import { act, problem, refresh } from "../store";
import { cn, Dialog, ErrorText } from "../ui";

export function WeekPage({ state }: { state: State }) {
  const [params] = useSearchParams();
  const asked = params.get("v");
  const monday = mondayOf(isDay(asked) ? asked : today());
  return <Week key={monday} state={state} monday={monday} />;
}

/** Kept while the app is open, so that a suggestion can be looked at and come back from. */
const kept = new Map<string, Record<string, number>>();

function Week({ state, monday }: { state: State; monday: string }) {
  const [error, setError] = useState<string | null>(null);
  const now = today();
  const days = weekDays(monday);
  const left = toShop(state.meals, days, now);
  const ahead = state.meals.some((m) => m.date >= now && days.includes(m.date));
  const remove = (m: Meal) => { setError(null); act(removeMeal(m.id)).catch((e: unknown) => setError(problem(e))); };
  // Suggestions are only on this page until they are put in; a day without one is left as it was.
  const [ideas, show] = useState<Record<string, number>>(() => kept.get(monday) ?? {});
  const setIdeas = (next: Record<string, number>) => { kept.set(monday, next); show(next); };
  const [busy, setBusy] = useState(false);
  const open = days.filter((d) => d >= now && !state.meals.some((m) => m.date === d) && !state.notes.some((n) => n.date === d));
  const offered = open.filter((d) => ideas[d] !== undefined);
  const fill = () => setIdeas(suggestDays(state.recipes, state.meals, now, open));
  /** What a day could have instead, as long as there is anything. */
  const other = (day: string) => suggestDays(state.recipes, state.meals, now, [day], Object.values(ideas))[day];
  const swap = (day: string) => { const id = other(day); if (id !== undefined) setIdeas({ ...ideas, [day]: id }); };
  const drop = (day: string) => setIdeas(Object.fromEntries(Object.entries(ideas).filter(([d]) => d !== day)));
  const accept = async () => {
    setBusy(true); setError(null);
    try {
      await act((async () => { for (const date of offered) { const r = state.recipes.find((x) => x.id === ideas[date]); if (r) await addMeal({ recipeId: r.id, date, servings: r.servings }); } })());
      setIdeas({});
    } catch (e) { setError(problem(e)); refresh().catch(() => {}); }
    setBusy(false);
  };
  const [moving, setMoving] = useState<Meal | null>(null);
  const move = async (day: string) => {
    if (!moving) return;
    setBusy(true); setError(null);
    try { await act(moveMeal(moving.id, day)); } catch (e) { setError(problem(e)); }
    setBusy(false); setMoving(null);
  };
  const go = (weeks: number) => `/veckan?v=${addDays(monday, weeks * 7)}`;

  return (
    <Page>
      <Sections />
      <header className="my-4 flex items-end justify-between">
        <div>
          <Title>{t("week.number", { n: weekNumber(monday) })}</Title>
          <p className="mt-1 text-muted-foreground">{t("week.span", { from: dayMonth(monday), to: dayMonth(days[6]!) })}</p>
        </div>
        <div className="-mr-3 flex">
          <IconLink to={go(-1)} label={t("week.previous")}><BackIcon /></IconLink>
          <IconLink to={go(1)} label={t("week.next")}><NextIcon /></IconLink>
        </div>
      </header>
      <ErrorText>{error}</ErrorText>
      <ol className="border-t-2 border-foreground">
        {days.map((day) => {
          const meals = state.meals.filter((m) => m.date === day);
          const note = meals.length ? undefined : state.notes.find((n) => n.date === day);
          const idea = meals.length || note ? undefined : state.recipes.find((r) => r.id === ideas[day]);
          return (
            <li key={day} aria-current={day === now ? "date" : undefined} className="grid min-h-20 grid-cols-[3.6rem_minmax(0,1fr)] items-center border-b border-border py-2">
              <div className="self-start pt-2 leading-tight">
                <span className={cn("block text-[0.95rem] font-semibold", day === now && "text-signature")}>{shortWeekday(day)}</span>
                <span className={cn("block font-display text-2xl leading-7", day === now && "text-signature")}>{Number(day.slice(8))}</span>
              </div>
              <div>
                {meals.map((m) => {
                  const r = state.recipes.find((x) => x.id === m.recipeId);
                  return r && (
                    <div key={m.id} className="flex items-center justify-between gap-2">
                      <Link to={`/recept/${r.id}?port=${m.servings}`} className="min-w-0 flex-1 py-2 focus-visible:outline-2 focus-visible:outline-ring">
                        <span className={dishName}>{r.title}</span>
                        <span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{[r.minutes && t("recipe.minutes", { n: r.minutes }), t("recipe.servings", { n: m.servings }), m.sent && m.date >= now && (state.kvitt || state.ica !== "off") && t("week.sent")].filter(Boolean).join(", ")}</span>
                      </Link>
                      {m.date >= now && <IconAction onClick={() => setMoving(m)} label={t("week.move", { title: r.title })} className="-mr-3 text-muted-foreground"><MoveIcon /></IconAction>}
                      <IconAction onClick={() => remove(m)} label={t("week.remove", { title: r.title })} className="-mr-3 text-muted-foreground"><CloseIcon /></IconAction>
                    </div>
                  );
                })}
                {note && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="py-2 text-muted-foreground">{t(`note.${note.kind}`)}</span>
                    <IconAction onClick={() => { setError(null); act(setNote(day, null)).catch((e: unknown) => setError(problem(e))); }} label={t("week.remove", { title: t(`note.${note.kind}`) })} className="-mr-3 text-muted-foreground"><CloseIcon /></IconAction>
                  </div>
                )}
                {idea && (
                  <div className="flex items-center justify-between gap-2">
                    <Link to={`/recept/${idea.id}`} className="min-w-0 flex-1 py-2 focus-visible:outline-2 focus-visible:outline-ring">
                      <span className={cn(dishName, "italic")}>{idea.title}</span>
                      <span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{[t("suggest.idea"), idea.minutes && t("recipe.minutes", { n: idea.minutes })].filter(Boolean).join(", ")}</span>
                    </Link>
                    {other(day) !== undefined && <button type="button" className={textButton} aria-label={t("suggest.swapFor", { title: idea.title })} onClick={() => swap(day)}>{t("suggest.swap")}</button>}
                    <IconAction onClick={() => drop(day)} label={t("week.remove", { title: idea.title })} className="-mr-3 text-muted-foreground"><CloseIcon /></IconAction>
                  </div>
                )}
                {meals.length === 0 && !idea && !note && <Link to={`/veckan/${day}`} className={cn(textButton, "min-h-14 w-full")}>{t("week.choose")}</Link>}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="mt-5">
        {offered.length > 0 && (
          <div className="mb-4">
            <button type="button" disabled={busy} className={inkButton} onClick={() => void accept()}>{tn("suggest.accept", offered.length)}</button>
            <button type="button" disabled={busy} className={textButton} onClick={() => setIdeas({})}>{t("suggest.forget")}</button>
          </div>
        )}
        {!offered.length && open.some((d) => other(d) !== undefined) && <button type="button" className={cn(textButton, "mb-2")} onClick={fill}>{tn("suggest.week", open.length)}</button>}
        {!offered.length && left.length > 0 && <Link to={`/veckan/handla?v=${monday}`} className={inkButton}>{t("week.shop")}</Link>}
        {!left.length && ahead && (state.kvitt || state.ica !== "off") && <p className="font-display text-xl leading-7 text-pretty">{t("week.allSent")}</p>}
      </div>
      <Dialog open={moving !== null} onClose={() => setMoving(null)} title={t("week.moveTo")}>
        {moving && <DayList state={state} from={monday} not={moving.date} busy={busy} onPick={(day) => void move(day)} />}
      </Dialog>
    </Page>
  );
}
