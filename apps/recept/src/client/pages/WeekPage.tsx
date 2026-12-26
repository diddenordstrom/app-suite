import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Meal, State } from "@/shared/api";
import { toShop } from "@/shared/shopping";
import { addDays, isDay, mondayOf, today, weekDays, weekNumber } from "@/shared/week";
import { removeMeal } from "../api";
import { BackIcon, CloseIcon, NextIcon } from "../components/icons";
import { dishName, IconAction, IconLink, inkButton, Page, textButton, Title } from "../components/Page";
import { Sections } from "../components/Sections";
import { dayMonth, shortWeekday } from "../format";
import { t } from "../i18n";
import { act, problem } from "../store";
import { cn, ErrorText } from "../ui";

export function WeekPage({ state }: { state: State }) {
  const [params] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const now = today();
  const asked = params.get("v");
  const monday = mondayOf(isDay(asked) ? asked : now);
  const days = weekDays(monday);
  const left = toShop(state.meals, days, now);
  const ahead = state.meals.some((m) => m.date >= now && days.includes(m.date));
  const remove = (m: Meal) => { setError(null); act(removeMeal(m.id)).catch((e: unknown) => setError(problem(e))); };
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
                        <span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{[r.minutes && t("recipe.minutes", { n: r.minutes }), t("recipe.servings", { n: m.servings }), m.sent && m.date >= now && state.kvitt && t("week.inKvitt")].filter(Boolean).join(", ")}</span>
                      </Link>
                      <IconAction onClick={() => remove(m)} label={t("week.remove", { title: r.title })} className="-mr-3 text-muted-foreground"><CloseIcon /></IconAction>
                    </div>
                  );
                })}
                {meals.length === 0 && <Link to={`/veckan/${day}`} className={cn(textButton, "min-h-14 w-full")}>{t("week.choose")}</Link>}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="mt-5">
        {left.length > 0 && <Link to={`/veckan/handla?v=${monday}`} className={inkButton}>{t("week.shop")}</Link>}
        {!left.length && ahead && state.kvitt && <p className="font-display text-xl leading-7 text-pretty">{t("week.allSent")}</p>}
      </div>
    </Page>
  );
}
