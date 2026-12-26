import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { formatAmount } from "@/shared/amounts";
import { type Ingredient, MAX_COMMENT, MAX_SERVINGS, type Recipe, type State, VERDICTS, type Verdict } from "@/shared/api";
import { cooked } from "@/shared/recipes";
import { withSteps } from "@/shared/steps";
import { timesIn } from "@/shared/times";
import { addDays, mondayOf, today } from "@/shared/week";
import { addMeal, pictureUrl, saveReview } from "../api";
import { CheckIcon, MinusIcon, PenIcon, PlusIcon } from "../components/icons";
import { Back, choice, Heading, IconAction, IconLink, inkButton, Page, textButton, Title } from "../components/Page";
import { TagLine } from "../components/Tags";
import { StepTimer } from "../components/Timers";
import { useWide } from "../components/useWide";
import { dayName, lastText, shortWeekday, upper } from "../format";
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

export function RecipePage({ state }: { state: State }) {
  const { id } = useParams();
  const recipe = state.recipes.find((r) => r.id === Number(id));
  if (!recipe) return <Page className="gap-4"><div><Back to="/" /></div><p className="mt-8 font-display text-xl">{t("recipe.missing")}</p></Page>;
  return <Shown key={recipe.id} recipe={recipe} state={state} />;
}

function Shown({ recipe: r, state }: { recipe: Recipe; state: State }) {
  const [params] = useSearchParams();
  const asked = Number(params.get("port"));
  const [servings, setServings] = useState(Number.isInteger(asked) && asked > 0 && asked <= MAX_SERVINGS ? asked : r.servings);
  const views = VIEWS.filter((v) => v !== "both" || (r.ingredients.length > 0 && r.steps.length > 0));
  const placed = withSteps(r.ingredients, r.steps);
  const wide = useWide();
  const [wanted, setWanted] = useState<View>(() => load<View>(VIEW) ?? "ingredients");
  const view = views.includes(wanted) ? wanted : "ingredients";
  const [done, setDone] = useState<number[]>(() => { const d = load<Done>(DONE); return d?.recipe === r.id && d.day === today() ? d.steps : []; });
  const tick = (steps: number[]) => { setDone(steps); save(DONE, { recipe: r.id, day: today(), steps } satisfies Done); };

  const c = cooked(state.meals, today()).get(r.id);
  const amount = (i: Ingredient) => formatAmount(i.amount === null ? null : (i.amount * servings) / r.servings, i.unit);
  const step = servings % 2 === 0 && servings > 2 ? 2 : 1;
  const loose = placed.filter((i) => i.step === null);
  const line = (i: Ingredient, n: number) => <span key={n} className="block font-semibold">{`${amount(i)} ${i.name}`.trim()}</span>;

  const list = r.ingredients.length ? (
    <ul className="font-display text-xl leading-snug">
      {r.ingredients.map((i, n) => <li key={n} className="grid grid-cols-[6rem_minmax(0,1fr)] border-b border-border py-2"><span className="text-muted-foreground">{amount(i)}</span><span>{i.name}</span></li>)}
    </ul>
  ) : <p className="py-4 font-display text-xl">{t("recipe.noIngredients")}</p>;
  /** `together`: each step with what it uses above it. */
  const method = (together: boolean) => r.steps.length ? (
    <ol className="mt-4 space-y-5">
      {r.steps.map((s, n) => (
        <li key={n}>
          <button type="button" role="checkbox" aria-checked={done.includes(n)} onClick={() => tick(done.includes(n) ? done.filter((x) => x !== n) : [...done, n])}
            className={cn("grid w-full grid-cols-[2.75rem_minmax(0,1fr)] text-left select-text focus-visible:outline-2 focus-visible:outline-ring", done.includes(n) && "text-muted-foreground line-through")}>
            <span className={cn("grid size-7 place-items-center border-[1.5px] border-foreground text-base font-semibold no-underline", done.includes(n) && "bg-foreground text-background")}>{done.includes(n) ? <CheckIcon className="size-5" /> : n + 1}</span>
            <span>
              {together && <span className="mb-1 block leading-relaxed empty:hidden">{placed.filter((i) => i.step === n).map(line)}</span>}
              <span className="block font-display text-xl leading-[1.45] text-pretty">{s}</span>
            </span>
          </button>
          {!done.includes(n) && <div className="pl-11">{timesIn(s).map((seconds, i) => <StepTimer key={`${i}:${seconds}`} id={`${r.id}:${n}:${i}`} recipe={r.id} title={r.title} step={n} seconds={seconds} />)}</div>}
        </li>
      ))}
      {done.length > 0 && <li><button type="button" className={textButton} onClick={() => tick([])}>{t("recipe.startOver")}</button></li>}
    </ol>
  ) : <p className="py-4 font-display text-xl">{t("recipe.noSteps")}</p>;
  const amountsFor = r.ingredients.length > 0 && (
    <div className="mt-2 flex items-center">
      <span className="mr-auto text-muted-foreground">{t("recipe.amountFor")}</span>
      <IconAction label={t("recipe.fewer")} disabled={servings <= 1} onClick={() => setServings(servings - step)}><MinusIcon /></IconAction>
      <span role="status" className="min-w-18 text-center font-semibold">{t("recipe.servings", { n: servings })}</span>
      <IconAction label={t("recipe.more")} disabled={servings >= MAX_SERVINGS} onClick={() => setServings(Math.min(MAX_SERVINGS, servings + (servings % 2 === 0 ? 2 : 1)))} className="-mr-3"><PlusIcon /></IconAction>
    </div>
  );

  return (
    <Page className={wide ? "max-w-5xl pr-[max(1.5rem,env(safe-area-inset-right))] pl-[max(1.5rem,env(safe-area-inset-left))]" : undefined}>
      <div className="flex justify-between"><Back to="/" /><IconLink to={`/recept/${r.id}/andra`} label={t("edit.title")} className="-mr-3"><PenIcon /></IconLink></div>
      {r.picture !== null && <img src={pictureUrl(r.id, r.picture)} alt="" className={cn("mt-1 mb-4 w-full bg-muted object-cover", wide ? "h-52" : "aspect-[4/3]")} />}
      <Title className="mt-1">{r.title}</Title>
      <p className="mt-3 text-muted-foreground">
        {[r.minutes && `${t("recipe.minutes", { n: r.minutes })}.`, c ? tn("recipe.cooked", c.times, { day: lastText(c.last) }) : t("recipe.neverLong")].filter(Boolean).join(" ")}
        {r.source && <> {r.sourceUrl ? <a href={r.sourceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">{t("recipe.source", { source: r.source })}</a> : t("recipe.source", { source: r.source })}</>}
      </p>
      <TagLine recipe={r} className="mt-1 text-base" />

      {wide ? (
        <div className="rule-double mt-5 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-x-10 pt-4">
          {/* Stays while the steps scroll by; a list longer than the screen scrolls by itself. */}
          <section className="sticky top-0 max-h-dvh overflow-y-auto pt-1 pb-4"><Heading>{t("recipe.ingredients")}</Heading>{amountsFor}{list}</section>
          <section className="pt-1"><Heading>{t("recipe.steps")}</Heading>{method(false)}</section>
        </div>
      ) : (
        <section className="rule-double mt-5">
          <div role="group" aria-label={t("recipe.views")} className="flex gap-6 border-b border-border">
            {views.map((v) => <button key={v} type="button" aria-pressed={view === v} className={choice(view === v)} onClick={() => { setWanted(v); save(VIEW, v); }}>{t(`recipe.${v}`)}</button>)}
          </div>
          {view !== "steps" && amountsFor}
          {view === "ingredients" && list}
          {view === "both" && loose.length > 0 && <div className="mt-2 border-b border-border pb-4 leading-relaxed"><span className="block text-muted-foreground">{t("recipe.loose")}</span>{loose.map(line)}</div>}
          {view !== "ingredients" && method(view === "both")}
        </section>
      )}

      <div className="w-full max-w-xl">
        <ReviewPart recipe={r} state={state} />
        <PlanPart recipe={r} state={state} servings={servings} />
      </div>
    </Page>
  );
}

function ReviewPart({ recipe: r, state }: { recipe: Recipe; state: State }) {
  const mine = r.reviews.find((v) => v.userId === state.me);
  const [comment, setComment] = useState(mine?.comment ?? "");
  const [error, setError] = useState<string | null>(null);
  const put = (verdict: Verdict | null) => { setError(null); act(saveReview(r.id, verdict, comment.trim())).catch((e: unknown) => setError(problem(e))); };
  return (
    <section className="rule-double mt-7 pt-4">
      <Heading>{t("review.title")}</Heading>
      <div className="mt-1 flex gap-6">
        {VERDICTS.map((v) => <button key={v} type="button" aria-pressed={mine?.verdict === v} className={choice(mine?.verdict === v)} onClick={() => put(mine?.verdict === v ? null : v)}>{t(`review.${v}`)}</button>)}
      </div>
      <textarea value={comment} onChange={(e) => setComment(e.target.value)} onBlur={() => { if (comment.trim() !== (mine?.comment ?? "")) put(mine?.verdict ?? null); }} maxLength={MAX_COMMENT} rows={1} aria-label={t("review.comment")} placeholder={t("review.comment")}
        className="mt-2 field-sizing-content w-full resize-none border-b border-border bg-transparent py-2 font-display text-xl leading-snug italic outline-none placeholder:text-muted-foreground/75 focus:border-signature" />
      {r.reviews.filter((v) => v.userId !== state.me).map((v) => (
        <p key={v.userId} className="mt-3"><span className="font-semibold">{state.members.find((m) => m.id === v.userId)?.name}</span>{v.verdict && `: ${t(`review.${v.verdict}`).toLocaleLowerCase()}`}{v.comment && <span className="block font-display text-xl leading-snug italic">{v.comment}</span>}</p>
      ))}
      <ErrorText>{error}</ErrorText>
    </section>
  );
}

function PlanPart({ recipe: r, state, servings }: { recipe: Recipe; state: State; servings: number }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; week?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = today();
  const put = async (date: string, isCooked: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await act(addMeal({ recipeId: r.id, date, servings, cooked: isCooked }));
      setSaid(isCooked ? { text: t("recipe.cookedSaved") } : { text: t("plan.done", { day: dayName(date) }), week: `/veckan?v=${mondayOf(date)}` });
      setOpen(false);
    } catch (e) { setError(problem(e)); }
    setBusy(false);
  };
  return (
    <section className="mt-7">
      {said && <p role="status" className="mb-3 flex flex-wrap items-center gap-x-3 font-display text-xl">{said.text}{said.week && <Link to={said.week} className={cn(textButton, "font-sans")}>{t("plan.see")}</Link>}</p>}
      <button type="button" className={inkButton} onClick={() => { setError(null); setOpen(true); }}>{t("recipe.plan")}</button>
      {!state.meals.some((m) => m.recipeId === r.id && m.date === now) && <button type="button" disabled={busy} className={cn(textButton, "mt-1")} onClick={() => void put(now, true)}>{t("recipe.cookedToday")}</button>}
      {!open && <ErrorText>{error}</ErrorText>}
      <Dialog open={open} onClose={() => setOpen(false)} title={t("plan.title")}>
        <ul>
          {Array.from({ length: 14 }, (_, n) => addDays(now, n)).map((day) => (
            <li key={day} className="border-t border-border">
              <button type="button" disabled={busy} onClick={() => void put(day, false)} className="grid min-h-12 w-full grid-cols-[4.5rem_minmax(0,1fr)] items-center text-left focus-visible:outline-2 focus-visible:outline-ring">
                <span className="font-semibold">{shortWeekday(day)} {Number(day.slice(8))}</span>
                <span className="truncate text-muted-foreground">{state.meals.filter((m) => m.date === day).map((m) => state.recipes.find((x) => x.id === m.recipeId)?.title).join(", ") || (day === now && upper(t("recipe.today")))}</span>
              </button>
            </li>
          ))}
        </ul>
        <ErrorText>{error}</ErrorText>
      </Dialog>
    </section>
  );
}
