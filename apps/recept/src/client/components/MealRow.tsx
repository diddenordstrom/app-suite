import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import { type Course, COURSES, MAX_SERVINGS, type Meal, type Recipe, type State } from "@/shared/api";
import { courseOf } from "@/shared/planning";
import { changeMeal, removeMeal } from "../api";
import { dayName, shortWeekday } from "../format";
import { t } from "../i18n";
import { act, problem } from "../store";
import { cn, Dialog, ErrorText, SwipeRow } from "../ui";
import { DayList } from "./DayList";
import { MinusIcon, PlusIcon } from "./icons";
import { dishName, IconAction, IconLink, textButton } from "./Page";

/** A day with its date to the left, and a way to put one more dish on it: there can be as many as one likes. */
export function DayRow({ day, now, children, lit, more, over }: { /** Something is held over it. */ over?: boolean; day: string; now: boolean; children: ReactNode; /** Where one more dish is chosen. */ more?: string | false; /** Waits for an answer. */ lit?: boolean }) {
  return (
    <li data-day={day} aria-current={now ? "date" : undefined} className={cn("grid min-h-17 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-1 border-t border-border py-2 first:border-t-0", lit && "-mx-6 bg-muted px-6 py-3.5", over && "rounded-md outline-2 outline-signature")}>
      <div className="flex items-center self-start">
        <div className="min-w-7 pt-1.5 leading-tight">
        <span className={cn("block text-[0.95rem] text-muted-foreground", now && "font-semibold text-signature")}>{shortWeekday(day).toLocaleLowerCase()}</span>
        <span className={cn("block text-[1.35rem] leading-6 font-semibold tabular-nums", now && "text-signature")}>{Number(day.slice(8))}</span>
        </div>
        {more && <IconLink to={more} label={t("week.more", { day: dayName(day) })} className="text-signature"><PlusIcon /></IconLink>}
      </div>
      <div className="min-w-0">{children}</div>
    </li>
  );
}
/** What there is of a day without a dish, and what can be done about it. */
export const DayText = ({ children, action }: { children: ReactNode; action?: ReactNode }) => <div className="flex min-h-11 items-center justify-between gap-3"><span className="text-[1.05rem] text-muted-foreground">{children}</span>{action}</div>;

/** A planned dish. Everything that can be done with it is behind one word; a swipe to the left is a shorter way to take it off. */
export function MealRow({ meal, recipe, state, note, fixed, several, onSwipe }: { /** One of a few that day, so it says which course it is. */ several?: boolean; onSwipe?: () => void; meal: Meal; recipe: Recipe; state: State; note?: string | false; /** A day that has been: only taken away. */ fixed?: boolean }) {
  const [open, setOpen] = useState(false);
  const course = several || meal.course ? courseOf(meal, recipe) : null;
  const row = (
    <div className="flex items-center justify-between gap-3">
      <Link draggable={false} to={`/recept/${recipe.id}?port=${meal.servings}&maltid=${meal.id}`} className="min-w-0 flex-1 py-1.5 focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring">
        {course && <span className="block text-[0.95rem] text-muted-foreground">{t(`course.${course}`)}</span>}
        <span className={dishName}>{recipe.title}</span>
        <span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{[recipe.minutes && t("recipe.minutes", { n: recipe.minutes }), t("recipe.servings", { n: meal.servings }), note].filter(Boolean).join(", ")}</span>
      </Link>
      <button type="button" className={cn(textButton, "focus-visible:-outline-offset-2")} aria-label={t("meal.changeFor", { title: recipe.title })} onClick={() => setOpen(true)}>{t("meal.change")}</button>
    </div>
  );
  // To the left only: to the right is the way back on an iPhone.
  return (
    <>
      <SwipeRow left={onSwipe && { label: t("common.remove"), icon: null, className: "bg-muted text-foreground", run: onSwipe }}>{row}</SwipeRow>
      {open && <MealDialog meal={meal} title={recipe.title} state={state} fixed={fixed} course={course} onClose={() => setOpen(false)} />}
    </>
  );
}

function MealDialog({ meal, title, state, fixed, course, onClose }: { course: Course | null; meal: Meal; title: string; state: State; fixed?: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (what: Promise<unknown>, close: boolean) => { setBusy(true); setError(null); try { await act(what); if (close) onClose(); } catch (e) { setError(problem(e)); } setBusy(false); };
  const serve = (n: number) => void run(changeMeal(meal.id, { servings: n }), false);
  return (
    <Dialog open onClose={onClose} title={title}>
      <ErrorText>{error}</ErrorText>
      {!fixed && (
        <>
          {course && (
            <div role="group" aria-label={t("course.which")} className="mb-4 flex flex-wrap gap-2">
              {COURSES.map((c) => <button key={c} type="button" disabled={busy} aria-pressed={c === course} onClick={() => { if (c !== course) void run(changeMeal(meal.id, { course: c }), false); }} className={cn("min-h-11 rounded-md border px-3.5 text-[0.95rem] font-semibold focus-visible:outline-2 focus-visible:outline-ring", c === course ? "border-foreground bg-foreground text-background" : "border-border")}>{t(`course.${c}`)}</button>)}
            </div>
          )}
          <div className="flex items-center">
            <span className="mr-auto font-semibold">{t("meal.servings")}</span>
            <IconAction label={t("recipe.fewer")} disabled={busy || meal.servings <= 1} onClick={() => serve(meal.servings - 1)}><MinusIcon /></IconAction>
            <span role="status" className="min-w-10 text-center font-semibold tabular-nums">{meal.servings}</span>
            <IconAction label={t("recipe.more")} disabled={busy || meal.servings >= MAX_SERVINGS} onClick={() => serve(meal.servings + 1)} className="-mr-3"><PlusIcon /></IconAction>
          </div>
          {(meal.sent || meal.freshSent) && <p className="pb-2 text-[0.95rem] text-muted-foreground">{t("meal.onList")}</p>}
          <p className="pt-2 pb-1 font-semibold">{t("week.moveTo")}</p>
          <DayList state={state} not={meal.date} busy={busy} onPick={(date) => void run(changeMeal(meal.id, { date }), true)} />
        </>
      )}
      <button type="button" disabled={busy} className={cn(textButton, "mt-2")} onClick={() => void run(removeMeal(meal.id), true)}>{t("meal.remove")}</button>
    </Dialog>
  );
}
