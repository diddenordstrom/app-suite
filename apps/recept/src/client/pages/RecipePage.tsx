import { useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { type Ingredient, MAX_COMMENT, MAX_SERVINGS, type Recipe, type State, type Swapped } from "@/shared/api";
import { type Nutrition, nutritionOf, roundKcal } from "@/shared/nutrition";
import { canEdit, cooked } from "@/shared/recipes";
import { withSteps } from "@/shared/steps";
import { amountOf, swapOf, used, wordsFor } from "@/shared/swaps";
import { timesIn } from "@/shared/times";
import { addDays, isDay, today } from "@/shared/week";
import { addMeal, changeMeal, pictureUrl, removeMeal, saveRemark, setExcluded, setFavourite } from "../api";
import { CheckIcon, HeartIcon, MinusIcon, PenIcon, PlusIcon } from "../components/icons";
import { Back, field, Heading, IconAction, IconLink, inkButton, outlineButton, Page, textButton, Title, tray, trayPiece } from "../components/Page";
import { TagLine } from "../components/Tags";
import { DayList } from "../components/DayList";
import { StepTimer } from "../components/Timers";
import { useWide } from "../components/useWide";
import { dayName, lastText, level, upper } from "../format";
import { t, tn } from "../i18n";
import { load, save } from "../keep";
import { act, problem } from "../store";
import { cn, Dialog, ErrorText } from "../ui";

const VIEW = "recept:flik";
const VIEWS = ["ingredients", "steps", "both"] as const;
type View = (typeof VIEWS)[number];
/** Steps ticked off in what is being cooked. Another dish, or another day, starts from the top. */
const DONE = "recept:klart";
interface Done { recipe: number; day: string; steps: number[] }
/** What something else is used for, when the dish isn't planned: then no meal can remember it. */
const SWAPS = "recept:bytt";
interface Swaps { recipe: number; day: string; swapped: Swapped[] }
/** From where a dish is chosen for a day (?dag=): the page that asked for one, which is two steps back. */
export interface Picking { week: string }

export function RecipePage({ state }: { state: State }) {
  const { id } = useParams();
  const recipe = state.recipes.find((r) => r.id === Number(id));
  if (!recipe) return <Page className="gap-4"><div><Back to="/recept" /></div><p className="mt-8 font-display text-xl">{t("recipe.missing")}</p></Page>;
  return <Shown key={recipe.id} recipe={recipe} state={state} />;
}

function Shown({ recipe: r, state }: { recipe: Recipe; state: State }) {
  const [params] = useSearchParams();
  const asked = Number(params.get("port")), dag = params.get("dag");
  /** The day it is being chosen for; then the page is for reading, and the one thing to do is to put it there. */
  const pickFor = isDay(dag) ? dag : null;
  const [servings, setServings] = useState(Number.isInteger(asked) && asked > 0 && asked <= MAX_SERVINGS ? asked : r.servings);
  const views = VIEWS.filter((v) => v !== "both" || (r.ingredients.length > 0 && r.steps.length > 0));
  const placed = withSteps(r.ingredients, r.steps);
  const wide = useWide();
  const [wanted, setWanted] = useState<View>(() => (params.get("laga") ? "both" : load<View>(VIEW) ?? "ingredients"));
  const stepsAt = useRef<HTMLElement>(null);
  const [heartError, setHeartError] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  /** To the steps, with what each needs. */
  const cook = () => { setWanted("both"); requestAnimationFrame(() => stepsAt.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })); };
  const view = views.includes(wanted) ? wanted : "ingredients";
  const [done, setDone] = useState<number[]>(() => { const d = load<Done>(DONE); return d?.recipe === r.id && d.day === today() ? d.steps : []; });
  const tick = (steps: number[]) => { setDone(steps); save(DONE, { recipe: r.id, day: today(), steps } satisfies Done); };

  const c = cooked(state.meals, today()).get(r.id);
  const amount = (i: Ingredient) => amountOf(i, servings, r.servings);

  // The meal one came from, or else today's: also when it was opened from the cookbook or from a timer.
  const own = state.meals.filter((m) => m.recipeId === r.id), meal = pickFor ? undefined : own.find((m) => m.id === Number(params.get("maltid"))) ?? own.find((m) => m.date === today());
  const [loosely, setLoosely] = useState<Swapped[]>(() => { const s = load<Swaps>(SWAPS); return s?.recipe === r.id && s.day === today() ? s.swapped : []; });
  const now = { swapped: meal ? meal.swapped : loosely };
  const [swapping, setSwapping] = useState(false);
  const [swapError, setSwapError] = useState<string | null>(null);
  const swap = async (i: Ingredient) => {
    const to = { name: i.name, home: false, on: !swapOf(now, i) };
    if (!meal) {
      const swapped = [...loosely.filter((s) => s.name !== i.name), ...(to.on ? [{ name: i.name, home: false }] : [])];
      setLoosely(swapped);
      return save(SWAPS, { recipe: r.id, day: today(), swapped } satisfies Swaps);
    }
    setSwapping(true); setSwapError(null);
    try { await act(changeMeal(meal.id, { swap: to })); } catch (e) { setSwapError(problem(e)); }
    setSwapping(false);
  };
  /** Under an ingredient that something else goes as well as. */
  const swapRow = (i: Ingredient) => i.or && (
    <button type="button" disabled={swapping} onClick={() => void swap(i)} className="col-start-2 min-h-11 pb-1 text-left text-[0.95rem] text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">
      {swapOf(now, i) ? t("swap.instead", { what: wordsFor(i, servings, r.servings) }) : t("swap.offer")} <span className={cn("font-semibold text-signature", swapOf(now, i) && "whitespace-nowrap")}>{swapOf(now, i) ? t("swap.back") : wordsFor(i.or, servings, r.servings)}</span>
    </button>
  );
  /** What is done in another way, with the step that uses it. */
  const notes = (step: number | null) => placed.filter((i) => i.step === step && i.or?.note && swapOf(now, i)).map((i, n) => <span key={n} className="mt-1 mb-2 block rounded-md bg-signature-soft px-3 py-2.5 text-base leading-snug text-signature-foreground"><strong>{t("swap.with", { name: i.or!.name })}</strong> {i.or!.note}</span>);
  const onList = !!meal && meal.date > today() && (meal.sent || meal.freshSent) && r.ingredients.some((i) => i.or);
  const step = servings % 2 === 0 && servings > 2 ? 2 : 1;
  const loose = placed.filter((i) => i.step === null);
  const line = (i: Ingredient, n: number) => <span key={n} className="block font-semibold">{wordsFor(used(i, now), servings, r.servings)}</span>;

  const list = r.ingredients.length ? (
    <>
    <ErrorText>{swapError}</ErrorText>
    <ul className="mt-1 text-[1.1rem] leading-snug">
      {r.ingredients.map((i, n) => <li key={n} className={cn("grid grid-cols-[5.5rem_minmax(0,1fr)] border-t border-border py-2.5", i.or && "pb-0")}><span className="font-semibold tabular-nums">{amount(used(i, now))}</span><span>{used(i, now).name}</span>{swapRow(i)}</li>)}
    </ul>
    {onList && <p className="mt-1 text-[0.95rem] text-muted-foreground">{t("meal.onList")}</p>}
    </>
  ) : <p className="py-4 font-display text-xl">{t("recipe.noIngredients")}</p>;
  /** `together`: each step with what it uses above it. */
  const method = (together: boolean) => r.steps.length ? (
    <ol className="mt-4 space-y-5">
      {r.steps.map((s, n) => (
        <li key={n}>
          <button type="button" role="checkbox" aria-checked={done.includes(n)} onClick={() => tick(done.includes(n) ? done.filter((x) => x !== n) : [...done, n])}
            className={cn("grid w-full grid-cols-[2.75rem_minmax(0,1fr)] text-left select-text focus-visible:outline-2 focus-visible:outline-ring", done.includes(n) && "text-muted-foreground line-through")}>
            <span className={cn("grid size-7 place-items-center rounded-[2px] border-[1.5px] border-foreground text-base font-semibold no-underline", done.includes(n) && "bg-foreground text-background")}>{done.includes(n) ? <CheckIcon className="size-5" /> : n + 1}</span>
            <span>
              {together && <span className="mb-1 block leading-relaxed empty:hidden">{placed.filter((i) => i.step === n).map(line)}</span>}
              {notes(n)}
              <span className="block text-[1.1rem] leading-[1.5] text-pretty">{s}</span>
            </span>
          </button>
          {!done.includes(n) && <div className="pl-11">{timesIn(s).map((seconds, i) => <StepTimer key={`${i}:${seconds}`} id={`${r.id}:${n}:${i}`} recipe={r.id} title={r.title} step={n} seconds={seconds} />)}</div>}
        </li>
      ))}
      {done.length > 0 && <li><button type="button" className={textButton} onClick={() => tick([])}>{t("recipe.startOver")}</button></li>}
    </ol>
  ) : <p className="py-4 font-display text-xl">{t("recipe.noSteps")}</p>;
  /** For one serving, so it stays the same for however many it is made. */
  const nutrition = nutritionOf(r.ingredients.map((i) => used(i, now)), r.servings);
  const amountsFor = r.ingredients.length > 0 && (
    <>
    <div className="mt-2 flex items-center">
      <span role="status" className="mr-auto text-[1.06rem] font-bold">{tn("recipe.portions", servings)}</span>
      <IconAction label={t("recipe.fewer")} disabled={servings <= 1} onClick={() => setServings(servings - step)} className="mr-2 rounded-md border border-foreground"><MinusIcon /></IconAction>
      <IconAction label={t("recipe.more")} disabled={servings >= MAX_SERVINGS} onClick={() => setServings(Math.min(MAX_SERVINGS, servings + (servings % 2 === 0 ? 2 : 1)))} className="rounded-md border border-foreground"><PlusIcon /></IconAction>
    </div>
    {nutrition && <NutritionPart of={nutrition} />}
    </>
  );

  return (
    <Page className={wide ? "max-w-5xl pr-[max(1.5rem,env(safe-area-inset-right))] pl-[max(1.5rem,env(safe-area-inset-left))]" : undefined}>
      <div className="flex justify-between"><Back to="/recept" />
        <div className="-mr-3 flex">
          <IconAction label={t("home.favourite")} pressed={r.favourite} className="text-signature" onClick={() => { setHeartError(null); act(setFavourite(r.id, !r.favourite)).catch((e: unknown) => setHeartError(problem(e))); }}><HeartIcon on={r.favourite} /></IconAction>
          {canEdit(r, state.rights) && <IconLink to={`/recept/${r.id}/andra`} label={t("edit.title")}><PenIcon /></IconLink>}
        </div>
      </div>
      <ErrorText>{heartError}</ErrorText>
      {r.picture !== null && <img src={pictureUrl(r.id, r.picture)} alt="" className={cn("mt-1 mb-5 bg-muted object-cover", wide ? "h-64 w-full" : "-mx-6 aspect-[4/3] w-[calc(100%+3rem)] max-w-none")} />}
      <Title className="mt-1">{r.title}</Title>
      <p className="mt-3 text-muted-foreground">
        {[(r.minutes || r.difficulty) && `${upper([r.minutes && t("recipe.minutes", { n: r.minutes }), level(r)].filter(Boolean).join(", "))}.`, c ? tn("recipe.cooked", c.times, { day: lastText(c.last) }) : t("recipe.neverLong")].filter(Boolean).join(" ")}
        {r.source && <> {r.sourceUrl ? <a href={r.sourceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">{t("recipe.source", { source: r.source })}</a> : t("recipe.source", { source: r.source })}</>}
      </p>
      <TagLine recipe={r} className="mt-1 text-base" />
      {!pickFor && <><div className="mt-5 grid max-w-xl grid-cols-[3fr_2fr] gap-2.5">
        {wide ? <button type="button" className={cn(inkButton, "col-span-2")} onClick={() => setPlanning(true)}>{t("recipe.plan")}</button> : <><button type="button" className={inkButton} onClick={cook}>{t("recipe.cook")}</button><button type="button" className={outlineButton} onClick={() => setPlanning(true)}>{t("recipe.planShort")}</button></>}
      </div>
      <PlanPart recipe={r} state={state} servings={servings} swapped={meal ? undefined : loosely} open={planning} setOpen={setPlanning} /></>}

      {wide ? (
        <div className="mt-6 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-x-10">
          {/* Stays while the steps scroll by; a list longer than the screen scrolls by itself. */}
          <section className="sticky top-0 max-h-dvh overflow-y-auto pt-1 pb-4"><Heading>{t("recipe.ingredients")}</Heading>{amountsFor}{list}</section>
          <section className="pt-1"><Heading>{t("recipe.steps")}</Heading>{notes(null)}{method(false)}</section>
        </div>
      ) : (
        <section ref={stepsAt} className="mt-5 scroll-mt-4">
          <div role="group" aria-label={t("recipe.views")} className={cn(tray, "mb-3")}>
            {views.map((v) => <button key={v} type="button" aria-pressed={view === v} className={trayPiece(view === v)} onClick={() => { setWanted(v); save(VIEW, v); }}>{t(`recipe.${v}`)}</button>)}
          </div>
          {view !== "steps" && amountsFor}
          {view === "ingredients" && list}
          {view === "both" && loose.length > 0 && <div className="mt-2 border-b border-border pb-4 leading-relaxed"><span className="block text-muted-foreground">{t("recipe.loose")}</span>{loose.map(line)}</div>}
          {view !== "ingredients" && notes(null)}
          {view !== "ingredients" && method(view === "both")}
        </section>
      )}

      <div className="w-full max-w-xl">
        <HomePart recipe={r} state={state} />
      </div>
      {pickFor && <AddPart recipe={r} day={pickFor} servings={servings} swapped={loosely} />}
    </Page>
  );
}

/** About what one serving gives, and what it was counted with: no goal, and nothing to fill in. */
function NutritionPart({ of: n }: { of: Nutrition }) {
  const g = (x: number) => Math.round(x);
  const notes = [n.assumed.length > 0 && t("nutrition.assumed", { what: n.assumed.map((a) => `${a.grams} g ${a.name}`).join(", ") }), n.missing.length > 0 && t("nutrition.missing", { what: n.missing.join(", ") })].filter(Boolean);
  return (
    <div className="mt-2 mb-3 text-[0.95rem] leading-snug">
      <p><span className="font-semibold">{t("nutrition.main", { kcal: roundKcal(n.kcal), protein: g(n.protein) })}</span>, {t("nutrition.rest", { carbs: g(n.carbs), fat: g(n.fat) })}</p>
      {notes.length > 0 && <p className="text-muted-foreground">{notes.join(" ")}</p>}
    </div>
  );
}

/** Puts the dish on the day it was looked at for, always in view. */
function AddPart({ recipe: r, day, servings, swapped }: { recipe: Recipe; day: string; servings: number; swapped: Swapped[] }) {
  const navigate = useNavigate();
  const from = useLocation().state as Picking | null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      await act(addMeal({ recipeId: r.id, date: day, servings, swapped }));
      // Past the list of dishes, so that going back from the week doesn't ask for one again.
      if (from && ((window.history.state as { idx?: number } | null)?.idx ?? 0) >= 2) navigate(-2); else navigate(from?.week ?? `/veckan?v=${day}`, { replace: true });
    } catch (e) { setError(problem(e)); setBusy(false); }
  };
  return (
    <div className="sticky bottom-[var(--timers,0px)] -mx-6 mt-auto bg-background px-6 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      <ErrorText>{error}</ErrorText>
      <button type="button" disabled={busy} className={inkButton} onClick={() => void add()}>{t("recipe.addTo", { day: dayName(day) })}</button>
    </div>
  );
}

/** Yes or no for the household, and what each of them wants to remember. */
function HomePart({ recipe: r, state }: { recipe: Recipe; state: State }) {
  const mine = r.remarks.find((v) => v.userId === state.me)?.comment ?? "";
  const [comment, setComment] = useState(mine);
  const [error, setError] = useState<string | null>(null);
  const run = (what: Promise<unknown>) => { setError(null); act(what).catch((e: unknown) => setError(problem(e))); };
  return (
    <section className="mt-8">
      <Heading>{t("home.title")}</Heading>
      <div role="group" aria-label={t("home.title")} className={cn(tray, "mt-3 max-w-xs")}>
        {[false, true].map((out) => <button key={String(out)} type="button" aria-pressed={r.excluded === out} className={trayPiece(r.excluded === out)} onClick={() => { if (r.excluded !== out) run(setExcluded(r.id, out)); }}>{t(out ? "plan.no" : "plan.yes")}</button>)}
      </div>
      <p className="mt-2 text-[0.95rem] text-muted-foreground text-pretty">{t(r.excluded ? "home.out" : r.favourite ? "home.loved" : "home.in")}</p>
      <textarea value={comment} onChange={(e) => setComment(e.target.value)} onBlur={() => { if (comment.trim() !== mine) run(saveRemark(r.id, comment.trim())); }} maxLength={MAX_COMMENT} rows={1} aria-label={t("home.comment")} placeholder={t("home.comment")}
        className="mt-3 field-sizing-content w-full resize-none border-b border-border bg-transparent py-2 font-display text-xl leading-snug italic outline-none placeholder:text-muted-foreground/75 focus:border-signature" />
      {r.remarks.filter((v) => v.userId !== state.me).map((v) => (
        <p key={v.userId} className="mt-3"><span className="font-semibold">{state.members.find((m) => m.id === v.userId)?.name}</span><span className="block font-display text-xl leading-snug italic">{v.comment}</span></p>
      ))}
      <ErrorText>{error}</ErrorText>
    </section>
  );
}

function PlanPart({ recipe: r, state, servings, swapped, open, setOpen }: { recipe: Recipe; state: State; servings: number; /** Chosen on the page for a dish that isn't planned, so it goes with it. */ swapped?: Swapped[]; open: boolean; setOpen: (v: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; week?: string; /** The meal, when it can be taken back. */ undo?: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = today();
  /** The day it was cooked, while that is asked for. */
  const [before, setBefore] = useState<string | null>(null);
  const own = state.meals.filter((m) => m.recipeId === r.id && m.date <= now).sort((a, b) => b.date.localeCompare(a.date)), had = (day: string) => own.some((m) => m.date === day);
  const take = async (id: number) => {
    setBusy(true);
    setError(null);
    try { await act(removeMeal(id)); setSaid(null); } catch (e) { setError(problem(e)); }
    setBusy(false);
  };
  const put = async (date: string, isCooked: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const id = await act(addMeal({ recipeId: r.id, date, servings, cooked: isCooked, swapped }));
      setSaid(isCooked ? { undo: id, text: date === now ? t("recipe.cookedSaved") : t("recipe.cookedSavedFor", { day: dayName(date) }), ...(date !== now && { week: `/veckan?v=${date}` }) } : { text: t("plan.done", { day: dayName(date) }), week: `/veckan?v=${date}` });
      setOpen(false);
      setBefore(null);
    } catch (e) { setError(problem(e)); }
    setBusy(false);
  };
  return (
    <section className="max-w-xl">
      {said && <p role="status" className="mt-3 flex flex-wrap items-center gap-x-3 font-display text-xl">{said.text}{said.week && <Link to={said.week} className={cn(textButton, "font-sans")}>{t("plan.see")}</Link>}{said.undo !== undefined && <button type="button" disabled={busy} className={cn(textButton, "font-sans")} onClick={() => void take(said.undo!)}>{t("recipe.cookedUndo")}</button>}</p>}
      <div className="mt-1 flex flex-wrap gap-x-6">
        {!had(now) && <button type="button" disabled={busy} className={textButton} onClick={() => void put(now, true)}>{t("recipe.cookedToday")}</button>}
        <button type="button" disabled={busy} className={textButton} onClick={() => { setError(null); setBefore(addDays(now, -1)); }}>{t("recipe.cookedBefore")}</button>
      </div>
      {!open && before === null && <ErrorText>{error}</ErrorText>}
      <Dialog open={open} onClose={() => setOpen(false)} title={t("plan.title")}>
        <DayList state={state} busy={busy} onPick={(day) => void put(day, false)} />
        <ErrorText>{error}</ErrorText>
      </Dialog>
      <Dialog open={before !== null} onClose={() => setBefore(null)} title={t("recipe.cookedWhen")}>
        <form onSubmit={(e) => { e.preventDefault(); if (before && !had(before)) void put(before, true); }}>
          <input type="date" required max={now} aria-label={t("recipe.cookedWhen")} value={before ?? ""} onChange={(e) => setBefore(e.target.value)} className={field} />
          <p className="mt-2 min-h-6 text-[0.95rem] text-muted-foreground">{before && had(before) ? t("recipe.cookedHad") : before && before <= now ? dayName(before) : ""}</p>
          <button type="submit" disabled={busy || !before || before > now || had(before)} className={cn(inkButton, "mt-3")}>{t("common.save")}</button>
          <ErrorText>{error}</ErrorText>
        </form>
        {own.length > 0 && (
          <section className="mt-6">
            <Heading>{t("recipe.cookedDays")}</Heading>
            <ul className="mt-1.5">
              {own.map((m) => <li key={m.id} className="flex min-h-12 items-center justify-between gap-4 border-b border-border">{upper(dayName(m.date))}<button type="button" disabled={busy} aria-label={t("recipe.cookedRemove", { day: dayName(m.date) })} className={textButton} onClick={() => void take(m.id)}>{t("common.remove")}</button></li>)}
            </ul>
          </section>
        )}
      </Dialog>
    </section>
  );
}
