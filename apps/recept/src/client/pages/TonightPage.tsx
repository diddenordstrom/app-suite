import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import type { Meal, Recipe, State } from "@/shared/api";
import { easyDishes, lunchDays, nextFree } from "@/shared/planning";
import { cooked } from "@/shared/recipes";
import { toThaw } from "@/shared/keeping";
import { endOf, nextStart } from "@/shared/trips";
import { addDays, daysBetween, today } from "@/shared/week";
import { addMeal, changeMeal, pictureUrl, setNote, setThawed } from "../api";
import { NextIcon } from "../components/icons";
import { Back, dishName, Heading, inkButton, outlineButton, Page, panel, textButton, Title } from "../components/Page";
import { Sections } from "../components/Sections";
import { dayMonth, dayName, inWords, recipeMeta, upper, weekdayName } from "../format";
import { t, tn } from "../i18n";
import { act, problem } from "../store";
import { cn, ErrorText } from "../ui";

/** When dinner is, for a dish that has to be started long before. */
const DINNER = 18 * 60;
const LONG = 90;

/** What is for dinner, what to take out for tomorrow, and nothing to decide. */
export function TonightPage({ state }: { state: State }) {
  const now = today(), tomorrow = addDays(now, 1);
  const on = (day: string) => state.meals.filter((m) => m.date === day).flatMap((meal) => { const recipe = state.recipes.find((r) => r.id === meal.recipeId); return recipe ? [{ meal, recipe }] : []; });
  const tonight = on(now), note = tonight.length ? undefined : state.notes.find((n) => n.date === now), next = on(tomorrow);
  const { weeks } = state.prefs, start = nextStart(state.periods, now), ahead = state.meals.filter((m) => m.date > now).map((m) => m.date).sort().at(-1);
  if (!state.recipes.length) return (
    <Page>
      <Sections />
      <div className="my-auto space-y-5 py-12"><Title>{t("list.empty")}</Title><p className="font-display text-xl leading-7 text-pretty">{t("list.emptyText")}</p><Link to="/recept/ny" className={inkButton}>{t("list.new")}</Link></div>
    </Page>
  );
  return (
    <Page>
      <Sections />
      {tonight.map(({ meal, recipe }, n) => <Dinner key={meal.id} meal={meal} recipe={recipe} state={state} first={n === 0} />)}
      {note && <header className="mt-5 space-y-1.5"><p className="text-muted-foreground">{upper(dayName(now))}</p><Title>{t(`note.${note.kind}`)}</Title></header>}
      {!tonight.length && !note && <OpenEvening state={state} />}
      {next.map(({ meal, recipe }) => { const things = toThaw(meal, recipe, state.prefs.frozen); return things.length > 0 && <Thaw key={meal.id} meal={meal} text={inWords(things)} title={recipe.title} />; })}
      {next.length > 0 && (
        <section className="mt-6">
          <Heading>{t("tonight.tomorrow")}</Heading>
          {next.map(({ meal, recipe }) => (
            <Link key={meal.id} to={`/recept/${recipe.id}?port=${meal.servings}`} className="flex min-h-14 items-center gap-3 py-1.5 focus-visible:outline-2 focus-visible:outline-ring">
              <span className={cn(dishName, "flex-1")}>{recipe.title}</span>
              {recipe.minutes && <span className="text-[0.95rem] text-muted-foreground">{t("recipe.minutes", { n: recipe.minutes })}</span>}
              <NextIcon className="size-4 text-muted-foreground" />
            </Link>
          ))}
        </section>
      )}
      {(!ahead || daysBetween(now, ahead) < (weeks > 1 ? 7 : 3)) && !state.periods.some((p) => p.start === start) && (
        <section className="mt-6">
          <Heading side={t("week.span", { from: dayMonth(start), to: dayMonth(addDays(endOf({ start, weeks }), -1)) })}>{t("tonight.nextWeeks")}</Heading>
          <Link to="/planera" className={cn(outlineButton, "mt-3")}>{tn("plan.start", weeks)}</Link>
        </section>
      )}
    </Page>
  );
}

function Dinner({ meal, recipe: r, state, first }: { meal: Meal; recipe: Recipe; state: State; first: boolean }) {
  const lunches = lunchDays(meal, state.meals, state.prefs), begin = r.minutes && r.minutes >= LONG ? DINNER - r.minutes : null;
  const time = (min: number) => `${Math.floor(min / 60)}.${String(min % 60).padStart(2, "0")}`;
  return (
    <article className={cn(!first && "mt-8")}>
      {r.picture !== null && <img src={pictureUrl(r.id, r.picture)} alt="" className="-mx-6 aspect-[4/3] w-[calc(100%+3rem)] max-w-none bg-muted object-cover" />}
      <div className="mt-5 space-y-2">
        <Title>{r.title}</Title>
        <p className="text-muted-foreground text-pretty">{[upper(weekdayName(meal.date)), r.minutes && t("recipe.minutes", { n: r.minutes }), t("recipe.servings", { n: meal.servings })].filter(Boolean).join(", ")}.{lunches.length > 0 && ` ${t("tonight.lunches", { days: inWords(lunches.map(weekdayName)) })}`}{begin !== null && begin > 0 && ` ${t("tonight.begin", { from: time(begin), to: time(DINNER) })}`}</p>
      </div>
      <div className="mt-5 grid grid-cols-[3fr_2fr] gap-2.5">
        <Link to={`/recept/${r.id}?port=${meal.servings}&laga=1`} className={inkButton}>{t("recipe.cook")}</Link>
        <Link to="/orkar-inte" className={outlineButton}>{t("tired.button")}</Link>
      </div>
    </article>
  );
}

/** Ticked by anyone in the household; then nobody is told about it in the evening. */
function Thaw({ meal, text, title }: { meal: Meal; text: string; title: string }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-5">
      <label className={cn(panel, "flex cursor-pointer items-center gap-3.5")}>
        <input type="checkbox" checked={meal.thawed} onChange={(e) => { setError(null); act(setThawed(meal.id, e.target.checked)).catch((x: unknown) => setError(problem(x))); }} className="size-6 shrink-0 accent-foreground" />
        <span className="leading-snug"><span className={cn("block text-[1.06rem] font-semibold", meal.thawed && "text-muted-foreground line-through")}>{t("thaw.take", { what: text })}</span><span className="block text-[0.95rem] text-muted-foreground">{t("thaw.for", { title })}</span></span>
      </label>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** Three at a time of what is made of next to nothing. */
function EasyList({ state, busy, onPick }: { state: State; busy: boolean; onPick: (r: Recipe) => void }) {
  const [from, setFrom] = useState(0);
  const all = easyDishes(state.recipes, state.meals, today()), last = cooked(state.meals, today());
  const shown = all.slice(from, from + 3);
  if (!all.length) return <p className="py-4 text-pretty">{t("easy.none")}</p>;
  return (
    <>
      <ul className="mt-2">
        {shown.map((r) => (
          <li key={r.id} className="border-t border-border first:border-t-0">
            <button type="button" disabled={busy} onClick={() => onPick(r)} className="flex w-full items-center gap-3.5 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-ring">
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (what: () => Promise<unknown>, to?: string) => { setBusy(true); setError(null); try { await act(what()); if (to) navigate(to); } catch (e) { setError(problem(e)); } setBusy(false); };
  return (
    <section>
      <header className="mt-5 space-y-1.5"><p className="text-muted-foreground">{upper(dayName(now))}</p><Title>{t("easy.title")}</Title></header>
      <EasyList state={state} busy={busy} onPick={(r) => void run(() => addMeal({ recipeId: r.id, date: now, servings: state.prefs.people, cooked: true }), `/recept/${r.id}?port=${state.prefs.people}&laga=1`)} />
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-x-6"><Link to={`/veckan/${now}`} className={textButton}>{t("fill.own")}</Link><button type="button" disabled={busy} className={textButton} onClick={() => void run(() => setNote(now, "out"))}>{t("fill.out")}</button><button type="button" disabled={busy} className={textButton} onClick={() => void run(() => setNote(now, "leftovers"))}>{t("note.leftovers")}</button></div>
    </section>
  );
}

/** Something simple instead of tonight's dish, which waits for the next empty day. */
export function TiredPage({ state }: { state: State }) {
  const navigate = useNavigate(), now = today();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tonight = state.meals.filter((m) => m.date === now), first = tonight[0];
  if (!first && !busy) return <Navigate to="/" replace />;
  const to = nextFree(state.meals, state.notes, now), dish = state.recipes.find((r) => r.id === first?.recipeId);
  const waits = first && toThaw(first, dish, state.prefs.frozen).length > 0 && daysBetween(now, to) > 2;
  const instead = async (what?: () => Promise<unknown>, path = "/") => {
    setBusy(true); setError(null);
    try {
      await act((async () => { for (const m of tonight) await changeMeal(m.id, { date: to }); await what?.(); })());
      navigate(path, { replace: true });
    } catch (e) { setError(problem(e)); setBusy(false); }
  };
  return (
    <Page>
      <div><Back to="/" /></div>
      <Title className="mt-2">{t("tired.title")}</Title>
      <div className={cn(panel, "mt-4")}><p className="font-semibold">{t("tired.moves", { title: dish?.title ?? "", day: dayName(to) })}</p>{waits && <p className="mt-0.5 text-[0.95rem] text-muted-foreground">{t("tired.meat")}</p>}</div>
      <EasyList state={state} busy={busy} onPick={(r) => void instead(() => addMeal({ recipeId: r.id, date: now, servings: state.prefs.people, cooked: true }), `/recept/${r.id}?port=${state.prefs.people}&laga=1`)} />
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-x-6"><button type="button" disabled={busy} className={textButton} onClick={() => void instead(() => setNote(now, "out"))}>{t("fill.out")}</button><button type="button" disabled={busy} className={textButton} onClick={() => void instead()}>{t("tired.only")}</button></div>
    </Page>
  );
}
