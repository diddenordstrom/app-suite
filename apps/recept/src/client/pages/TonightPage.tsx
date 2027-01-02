import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import type { Meal, Recipe, State } from "@/shared/api";
import { courseOf, easyDishes, isEvening, lunchDays, putOff, served } from "@/shared/planning";
import { cooked } from "@/shared/recipes";
import { toThaw } from "@/shared/keeping";
import { PLAN_AHEAD, planSpan } from "@/shared/trips";
import { addDays, daysBetween, today } from "@/shared/week";
import { addMeal, changeMeal, pictureUrl, setNote, setThawed } from "../api";
import { NextIcon } from "../components/icons";
import { Back, dishName, Heading, inkButton, outlineButton, Page, panel, textButton, Title } from "../components/Page";
import { Sections } from "../components/Sections";
import { dayName, inWords, minutes, recipeMeta, upper, weekdayName } from "../format";
import { t } from "../i18n";
import * as patch from "../patches";
import { quick } from "../store";
import { cn } from "../ui";

/** When dinner is, for a dish that has to be started long before. */
const DINNER = 18 * 60;
const LONG = 90;
const clock = (min: number) => `${Math.floor(min / 60)}.${String(min % 60).padStart(2, "0")}`;
/** "Börja 12.30 för att äta 18.00", for what takes long. */
const startOf = (r: Recipe): string | null => (r.minutes && r.minutes >= LONG && r.minutes < DINNER ? t("tonight.begin", { from: clock(DINNER - r.minutes), to: clock(DINNER) }) : null);

/** What is for dinner, what to take out for tomorrow, and nothing to decide. */
export function TonightPage({ state }: { state: State }) {
  const now = today(), tomorrow = addDays(now, 1);
  const on = (day: string) => served(day, state.meals, state.recipes);
  const tonight = on(now).filter(isEvening), note = tonight.length ? undefined : state.notes.find((n) => n.date === now), next = on(tomorrow);
  const { weeks } = state.prefs, span = planSpan(state, now), ahead = state.meals.filter((m) => m.date > now).map((m) => m.date).sort().at(-1);
  if (!state.recipes.length) return (
    <Page>
      <Sections />
      <div className="my-auto space-y-5 py-12"><Title>{t("list.empty")}</Title><p className="font-display text-xl leading-7 text-pretty">{t("list.emptyText")}</p><Link to="/recept/ny" className={inkButton}>{t("list.new")}</Link></div>
    </Page>
  );
  return (
    <Page>
      <Sections />
      {tonight.map(({ meal, recipe }, n) => <Dinner key={meal.id} meal={meal} recipe={recipe} state={state} first={n === 0} several={tonight.length > 1} />)}
      {note && <header className="mt-5 space-y-1.5"><p className="text-muted-foreground">{upper(dayName(now))}</p><Title>{t(`note.${note.kind}`)}</Title></header>}
      {!tonight.length && !note && <OpenEvening state={state} />}
      {next.map(({ meal, recipe }) => { const things = toThaw(meal, recipe, state.prefs.frozen); return things.length > 0 && <Thaw key={meal.id} meal={meal} text={inWords(things)} title={recipe.title} />; })}
      {next.length > 0 && (
        <section className="mt-6">
          <Heading>{t("tonight.tomorrow")}</Heading>
          {next.map(({ meal, recipe }) => (
            <Link key={meal.id} to={`/recept/${recipe.id}?port=${meal.servings}&maltid=${meal.id}`} className="flex min-h-14 items-center gap-3 py-1.5 focus-visible:outline-2 focus-visible:outline-ring">
              <span className="min-w-0 flex-1"><span className={dishName}>{recipe.title}</span>{startOf(recipe) && <span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{startOf(recipe)}</span>}</span>
              {recipe.minutes && <span className="text-[0.95rem] text-muted-foreground">{minutes(recipe.minutes)}</span>}
              <NextIcon className="size-4 text-muted-foreground" />
            </Link>
          ))}
        </section>
      )}
      {(span.shop ? daysBetween(now, span.shop) <= PLAN_AHEAD : !ahead || daysBetween(now, ahead) < (weeks > 1 ? 7 : 3)) && (
        <section className={cn(panel, "mt-6 py-4.5")}>
          <p className="text-[0.95rem] text-muted-foreground">{span.shop ? t("propose.shopOn", { day: span.shop === now ? t("recipe.today") : weekdayName(span.shop) }) : t("tonight.nextWeeks")}</p>
          <h2 className="mt-1 mb-3.5 font-display text-[1.55rem] leading-tight font-medium text-balance">{t(span.days > 7 ? "propose.readyMany" : "propose.ready")}</h2>
          <Link to="/planera" className={inkButton}>{t("propose.look")}</Link>
        </section>
      )}
    </Page>
  );
}

function Dinner({ meal, recipe: r, state, first, several }: { meal: Meal; recipe: Recipe; state: State; first: boolean; /** One of a few: smaller, so that all of them can be seen. */ several: boolean }) {
  const lunches = lunchDays(meal, state.meals, state.prefs), begin = startOf(r);
  return (
    <article className={cn(several && !first && "mt-6 border-t border-border")}>
      {r.picture !== null && !several && <img src={pictureUrl(r.id, r.picture)} alt="" className="-mx-6 aspect-[4/3] w-[calc(100%+3rem)] max-w-none bg-muted object-cover" />}
      <div className="mt-5 space-y-2">
        {several && <p className="text-muted-foreground">{t(`course.${courseOf(meal, r)}`)}</p>}
        <Title className={cn(several && "text-[1.9rem] leading-[1.1]")}>{r.title}</Title>
        <p className="text-muted-foreground text-pretty">{[upper(weekdayName(meal.date)), r.minutes && minutes(r.minutes), t("recipe.servings", { n: meal.servings })].filter(Boolean).join(", ")}.{lunches.length > 0 && ` ${t("tonight.lunches", { days: inWords(lunches.map(weekdayName)) })}`}{begin && ` ${begin}`}</p>
      </div>
      <div className="mt-5 grid grid-cols-[3fr_2fr] gap-2.5">
        <Link to={`/recept/${r.id}?port=${meal.servings}&maltid=${meal.id}&laga=1`} className={cn(inkButton, !first && "col-span-2")}>{t("recipe.cook")}</Link>
        {first && <Link to="/orkar-inte" className={outlineButton}>{t("tired.button")}</Link>}
      </div>
    </article>
  );
}

/** Ticked by anyone in the household; then nobody is told about it in the evening. */
function Thaw({ meal, text, title }: { meal: Meal; text: string; title: string }) {
  return (
    <div className="mt-5">
      <label className={cn(panel, "flex cursor-pointer items-center gap-3.5")}>
        <input type="checkbox" checked={meal.thawed} onChange={(e) => { const done = e.target.checked; void quick(() => setThawed(meal.id, done), patch.meal(meal.id, { thawed: done })); }} className="size-6 shrink-0 accent-foreground" />
        <span className="leading-snug"><span className={cn("block text-[1.06rem] font-semibold", meal.thawed && "text-muted-foreground line-through")}>{t("thaw.take", { what: text })}</span><span className="block text-[0.95rem] text-muted-foreground">{t("thaw.for", { title })}</span></span>
      </label>
    </div>
  );
}

/** Three at a time of what is made of next to nothing. */
function EasyList({ state, onPick }: { state: State; onPick: (r: Recipe) => void }) {
  const [from, setFrom] = useState(0);
  const all = easyDishes(state.recipes, state.meals, today()), last = cooked(state.meals, today());
  const shown = all.slice(from, from + 3);
  if (!all.length) return <p className="py-4 text-pretty">{t("easy.none")}</p>;
  return (
    <>
      <ul className="mt-2">
        {shown.map((r) => (
          <li key={r.id} className="border-t border-border first:border-t-0">
            <button type="button" onClick={() => onPick(r)} className="flex w-full items-center gap-3.5 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-ring">
              {r.picture !== null && <img src={pictureUrl(r.id, r.picture)} alt="" className="size-16 shrink-0 rounded-md bg-muted object-cover" />}
              <span className="min-w-0 flex-1"><span className={dishName}>{r.title}</span><span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{recipeMeta(r, last.get(r.id)?.last)}</span></span>
              <NextIcon className="size-4 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
      {all.length > 3 && <button type="button" className={textButton} onClick={() => setFrom(from + 3 >= all.length ? 0 : from + 3)}>{t("easy.others")}</button>}
    </>
  );
}

function OpenEvening({ state }: { state: State }) {
  const navigate = useNavigate(), now = today();
  const cook = (r: Recipe) => { const m = { recipeId: r.id, date: now, servings: state.prefs.people, cooked: true }; void quick(() => addMeal(m), patch.withMeal(state, m)); navigate(`/recept/${r.id}?port=${m.servings}&laga=1`); };
  const mark = (kind: "out" | "leftovers") => void quick(() => setNote(now, kind), patch.note(now, kind));
  return (
    <section>
      <header className="mt-5 space-y-1.5"><p className="text-muted-foreground">{upper(dayName(now))}</p><Title>{t("easy.title")}</Title></header>
      <EasyList state={state} onPick={cook} />
      <div className="flex flex-wrap gap-x-6"><Link to={`/veckan/${now}`} className={textButton}>{t("fill.own")}</Link><button type="button" className={textButton} onClick={() => mark("out")}>{t("fill.out")}</button><button type="button" className={textButton} onClick={() => mark("leftovers")}>{t("note.leftovers")}</button></div>
    </section>
  );
}

/** Something simple instead of tonight's dish, which waits for the next empty day. */
export function TiredPage({ state }: { state: State }) {
  const navigate = useNavigate(), now = today();
  const [gone, setGone] = useState(false);
  if (gone) return null;
  const moves = putOff(state, now), tonight = moves.filter((x) => x.meal.date === now), others = moves.filter((x) => x.meal.date !== now);
  if (!tonight.length) return <Navigate to="/" replace />;
  const to = tonight[0]!.to, list = (some: typeof moves) => inWords(some.map((x) => x.recipe.title));
  const waits = tonight.some((x) => toThaw(x.meal, x.recipe, state.prefs.frozen).length > 0) && daysBetween(now, to) > 2;
  const instead = (r?: Recipe | "out") => {
    setGone(true);
    // The whole dinner goes, each course as what it is.
    for (const { meal, to: date } of moves) void quick(() => changeMeal(meal.id, { date, ...(meal.course && { course: meal.course }) }), patch.meal(meal.id, { date }));
    if (r === "out") void quick(() => setNote(now, "out"), patch.note(now, "out"));
    else if (r) { const m = { recipeId: r.id, date: now, servings: state.prefs.people, cooked: true }; void quick(() => addMeal(m), patch.withMeal(state, m)); return navigate(`/recept/${r.id}?port=${m.servings}&laga=1`, { replace: true }); }
    navigate("/", { replace: true });
  };
  return (
    <Page>
      <div><Back to="/" /></div>
      <Title className="mt-2">{t("tired.title")}</Title>
      <div className={cn(panel, "mt-4")}><p className="font-semibold">{t("tired.moves", { title: list(tonight), day: dayName(to) })}</p>{others.length > 0 && <p className="mt-0.5 text-[0.95rem] text-muted-foreground">{t("tired.moves", { title: list(others), day: dayName(others[0]!.to) })}</p>}{waits && <p className="mt-0.5 text-[0.95rem] text-muted-foreground">{t("tired.meat")}</p>}</div>
      <EasyList state={state} onPick={(r) => instead(r)} />
      <div className="flex flex-wrap gap-x-6"><button type="button" className={textButton} onClick={() => instead("out")}>{t("fill.out")}</button><button type="button" className={textButton} onClick={() => instead()}>{t("tired.only")}</button></div>
    </Page>
  );
}
