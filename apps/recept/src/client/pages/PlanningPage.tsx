import { type ReactNode, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { COLD_GROUPS, type Prefs, type Recipe, type State } from "@/shared/api";
import { isDiet, isOut } from "@/shared/diet";
import { fromOpened } from "@/shared/mix";
import { asMeals, dishDays, ideasFor, isTheme, FIRST_DAYS, planFor, servingsFor } from "@/shared/planning";
import { countTags } from "@/shared/recipes";
import { MAX_WEEKS, nextStart, plannedWeeks } from "@/shared/trips";
import { addDays, daysBetween, isDay, mondayOf, today, weekDays, weekday, weekNumber } from "@/shared/week";
import { pictureUrl, planWeeks, savePrefs, setExcluded } from "../api";
import { BackIcon, HeartIcon, NextIcon } from "../components/icons";
import { Back, dishName, Heading, IconAction, inkButton, outlineButton, Page, textButton, Title, tray, trayPiece } from "../components/Page";
import { TagLine } from "../components/Tags";
import { dayName, inWords, level, shortWeekday, upper, weekdayName } from "../format";
import { t, tn } from "../i18n";
import { drop, load, save } from "../keep";
import * as patch from "../patches";
import { quick } from "../store";
import { cn } from "../ui";

/** Kept on the phone, so that half a plan is still there after the door has rung. */
const DRAFT = "recept:plan";
/** Which days got a dish the last time. */
const DAYS = "recept:dagar";
interface Draft { made: string; start: string; weeks: number; themes: (string | undefined)[]; dishes: Record<string, number>; said: number; no: number[] }
/** A kitchen with fewer dishes than this is no theme for a week. */
const ENOUGH = 2;

export function PlanningPage({ state }: { state: State }) {
  const now = today(), navigate = useNavigate();
  const [draft, show] = useState<Draft | null>(() => { const d = load<Draft>(DRAFT); return d && d.made === now && d.weeks && Object.values(d.dishes).every((id) => state.recipes.some((r) => r.id === id)) ? d : null; });
  const set = (d: Draft | null) => { show(d); if (d) save(DRAFT, d); else drop(DRAFT); };
  const finish = (d: Draft) => {
    const days = [...Object.keys(d.dishes), ...state.meals.map((m) => m.date)];
    const meals = Object.entries(d.dishes).map(([date, recipeId]) => ({ date, recipeId, servings: servingsFor(date, state.prefs, days) }));
    const mondays = Array.from({ length: d.weeks }, (_, w) => addDays(d.start, w * 7));
    // Kept until the server has it, so that no choices are lost with the connection.
    save(DRAFT, d);
    void quick(() => planWeeks(d.start, d.weeks, meals), patch.all((x) => ({ ...x, periods: [...new Set([...x.periods, ...mondays])] }), ...meals.map((m) => patch.withMeal(state, m)))).then((ok) => { if (ok) drop(DRAFT); });
    // With something on every day there is no rest to fill in.
    const has = [...days, ...state.notes.map((n) => n.date)], open = Array.from({ length: d.weeks * 7 }, (_, n) => addDays(d.start, n)).some((x) => x >= now && !has.includes(x));
    navigate(open ? `/planera/resten?v=${d.start}&antal=${d.weeks}` : `/veckan?v=${d.start}`, { replace: true });
  };
  if (!draft) return <Setup state={state} onGo={(d) => (Object.keys(d.dishes).length ? set(d) : finish(d))} />;
  return <Ideas state={state} draft={draft} set={set} finish={finish} />;
}

function Setup({ state, onGo }: { state: State; onGo: (d: Draft) => void }) {
  const now = today();
  const [params] = useSearchParams(), asked = params.get("v");
  const [start, setStart] = useState(() => (isDay(asked) && mondayOf(asked) >= mondayOf(now) ? mondayOf(asked) : nextStart(plannedWeeks(state), now)));
  const [on, setOn] = useState<number[]>(() => load<number[]>(DAYS) ?? FIRST_DAYS);
  const [weeks, setWeeks] = useState(state.prefs.weeks), each = Array.from({ length: weeks }, (_, w) => w);
  const [themes, setThemes] = useState<(string | undefined)[]>(() => Array.from({ length: MAX_WEEKS }, () => undefined));
  const tags = countTags(state.recipes.filter((r) => !isOut(r))).filter((x) => x.count >= ENOUGH && isTheme(x.tag)).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).map((x) => x.tag);
  const taken = [...state.meals.map((m) => m.date), ...state.notes.map((n) => n.date)];
  const plan = each.map((w) => dishDays(addDays(start, w * 7), on));
  const days = plan.flat().filter((d) => d >= now && !taken.includes(d));
  const sunday = servingsFor(addDays(start, 6), state.prefs, [...plan.flat(), ...state.meals.map((m) => m.date)]);
  // Said only when it is so: a Sunday's dish can't be lunch for a week without any other.
  const lasts = state.prefs.lunches && days.includes(addDays(start, 6)) && on.some((n) => n < 4);
  const go = () => {
    // As many the next time.
    save(DAYS, on);
    if (weeks !== state.prefs.weeks) void quick(() => savePrefs({ people: state.prefs.people, lunches: state.prefs.lunches, weeks }), patch.prefs({ weeks }));
    onGo({ made: now, start, weeks, themes, said: 0, no: [], dishes: planFor(state.recipes, state.meals, now, days, start, themes, state.prefs) });
  };
  return (
    <Page>
      <div><Back to="/veckan" /></div>
      <header className="mt-2 mb-5 flex items-end justify-between">
        <Title>{weeks > 1 ? t("plan.menus", { from: weekNumber(start), to: weekNumber(addDays(start, (weeks - 1) * 7)) }) : t("week.menu", { n: weekNumber(start) })}</Title>
        <div className="-mr-3 flex">
          <IconAction label={t("plan.earlier")} disabled={start <= mondayOf(now)} onClick={() => setStart(addDays(start, -7))}><BackIcon /></IconAction>
          <IconAction label={t("plan.later")} disabled={daysBetween(now, start) > 28} onClick={() => setStart(addDays(start, 7))}><NextIcon /></IconAction>
        </div>
      </header>
      <p className="mb-6 text-muted-foreground text-pretty">{basis(state.prefs)} <Link to="/installningar#middagarna" className="font-semibold text-signature focus-visible:outline-2 focus-visible:outline-ring">{t("meal.change")}</Link></p>
      <Heading>{t("plan.weeks")}</Heading>
      <div role="group" aria-label={t("plan.weeks")} className={cn(tray, "mt-3 mb-6")}>{Array.from({ length: MAX_WEEKS }, (_, i) => i + 1).map((n) => <button key={n} type="button" aria-pressed={weeks === n} className={cn(trayPiece(weeks === n), "text-lg")} onClick={() => setWeeks(n)}>{n}</button>)}</div>
      <Heading>{t("plan.days")}</Heading>
      <div role="group" aria-label={t("plan.days")} className="mt-3 grid grid-cols-7 gap-1.5">{weekDays(start).map((d, n) => <button key={n} type="button" aria-pressed={on.includes(n)} aria-label={weekdayName(d)} onClick={() => setOn(on.includes(n) ? on.filter((x) => x !== n) : [...on, n])} className={cn("min-h-12 rounded-md border text-base font-semibold focus-visible:outline-2 focus-visible:outline-ring", on.includes(n) ? "border-foreground bg-foreground text-background" : "border-border")}>{shortWeekday(d).toLocaleLowerCase()}</button>)}</div>
      <p className="mt-2.5 mb-6 text-[0.95rem] text-muted-foreground text-pretty empty:mt-0">{lasts && t("plan.sunday", { n: sunday })}</p>
      <Themes many={weeks > 2}>{each.map((w) => (
        <section key={w} className="mb-6">
          <Heading>{t("week.number", { n: weekNumber(addDays(start, w * 7)) })}</Heading>
          <div role="group" aria-label={t("plan.theme")} className="mt-2.5 flex flex-wrap gap-2">
            {[undefined, ...tags].map((tag) => <button key={tag ?? ""} type="button" aria-pressed={themes[w] === tag} onClick={() => setThemes(themes.map((x, n) => (n === w ? tag : x)))} className={cn("min-h-11 rounded-md border px-3.5 text-[0.95rem] font-semibold focus-visible:outline-2 focus-visible:outline-ring", themes[w] === tag ? "border-foreground bg-foreground text-background" : "border-border")}>{tag ? upper(tag) : t("plan.mixed")}</button>)}
          </div>
        </section>
      ))}</Themes>
      <button type="button" disabled={!days.length} className={inkButton} onClick={go}>{t("plan.show")}</button>
    </Page>
  );
}

/** Choices that nobody has to make: for many weeks they are folded away, so that the button is in view. */
const Themes = ({ many, children }: { many: boolean; children: ReactNode }) => (many
  ? <details className="mb-6"><summary className="flex min-h-11 cursor-pointer items-center border-t-2 border-foreground font-bold focus-visible:outline-2 focus-visible:outline-ring">{t("plan.themes")}</summary><div className="mt-3">{children}</div></details>
  : children);
/** What the plan goes by, in a sentence, so that it can be seen without being asked for. */
function basis({ people, lunches, frozen, avoid, lactoseFree }: Prefs): string {
  const cold = COLD_GROUPS.filter((g) => frozen[g]).map((g) => t(g === "seafood" ? "plan.seafood" : `cold.${g}`).toLocaleLowerCase());
  const without = [...avoid.map((a) => (isDiet(a) ? t(`diet.${a}`).toLocaleLowerCase() : a)), ...(lactoseFree ? [t("diet.lactoseWord")] : [])];
  return `${tn(lunches ? "plan.forLunch" : "plan.for", people)} ${cold.length ? t("plan.frozen", { what: inWords(cold) }) : t("plan.fresh")}${without.length ? ` ${t("plan.without", { what: inWords(without) })}` : ""}`;
}

function Ideas({ state, draft, set, finish }: { state: State; draft: Draft; set: (d: Draft | null) => void; finish: (d: Draft) => void }) {
  const days = Object.keys(draft.dishes).sort(), at = Math.min(draft.said, days.length - 1), day = days[at]!;
  const [three, setThree] = useState<Recipe[] | null>(null);
  const r = state.recipes.find((x) => x.id === draft.dishes[day])!;
  const all = [...days, ...state.meals.map((m) => m.date)];
  const pack = state.prefs.lessWaste ? fromOpened(day, [...state.meals, ...asMeals(draft.dishes, state.prefs, all)], new Map(state.recipes.map((x) => [x.id, x]))) : null;
  const on = (d: Draft) => { setThree(null); const next = { ...d, said: at + 1 }; if (at + 1 < days.length) set(next); else finish(next); };
  const no = () => {
    const w = Math.floor(daysBetween(draft.start, day) / 7), others = Object.fromEntries(Object.entries(draft.dishes).filter(([d]) => d !== day));
    const meals = [...state.meals, ...asMeals(others, state.prefs, all)];
    const wish = { day, late: w > 0, theme: draft.themes[w] };
    const more = ideasFor(state.recipes, meals, today(), wish, [...draft.no, r.id], state.prefs);
    // When everything has been said no to, those come again.
    setThree((more.length ? more : ideasFor(state.recipes, meals, today(), wish, [r.id], state.prefs)).slice(0, 3));
  };
  /** A no for good, where it is thought of. Other dishes are still to choose from. */
  const never = () => void quick(() => setExcluded(r.id, true), patch.recipe(r.id, { excluded: true, favourite: false }), { done: { text: t("plan.neverDone", { title: r.title }), go: { label: t("recipe.cookedUndo"), run: () => void quick(() => setExcluded(r.id, false), patch.recipe(r.id, { excluded: false })) } } });
  const meta = (x: Recipe) => [x.minutes && t("recipe.minutes", { n: x.minutes }), level(x), t("recipe.servings", { n: servingsFor(day, state.prefs, all) })].filter(Boolean).join(", ");
  return (
    <Page>
      <div className="flex items-center justify-between"><IconAction label={t("nav.back")} className="-ml-3" onClick={() => (three ? setThree(null) : at > 0 ? set({ ...draft, said: at - 1 }) : set(null))}><BackIcon /></IconAction><span role="status" className="text-muted-foreground tabular-nums">{t("plan.at", { n: at + 1, of: days.length })}</span></div>
      {three ? (
        <>
          <Title className="mt-3 mb-3">{three.length ? t("plan.pick") : t("plan.noMore")}</Title>
          <p className="mb-2 text-muted-foreground">{upper(dayName(day))}</p>
          <ul>
            {three.map((x) => (
              <li key={x.id} className="border-t border-border">
                <button type="button" onClick={() => on({ ...draft, dishes: { ...draft.dishes, [day]: x.id }, no: [...draft.no, r.id] })} className="flex w-full items-center gap-3.5 py-3 text-left focus-visible:outline-2 focus-visible:outline-ring">
                  {x.picture !== null && <img src={pictureUrl(x.id, x.picture)} alt="" className="size-20 shrink-0 rounded-md bg-muted object-cover" />}
                  <span className="min-w-0 flex-1"><span className={dishName}>{x.title}</span><span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{meta(x)}</span><TagLine recipe={x} /></span>
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap gap-x-6"><button type="button" className={textButton} onClick={() => setThree(null)}>{t("plan.undo")}</button><button type="button" className={textButton} onClick={() => { const rest = Object.fromEntries(Object.entries(draft.dishes).filter(([d]) => d !== day)); setThree(null); const next = { ...draft, dishes: rest, said: at }; if (at < days.length - 1) set(next); else finish(next); }}>{t("plan.leaveOpen")}</button></div>
          {!r.excluded && <button type="button" className={cn(textButton, "self-start")} onClick={never}>{t("plan.never", { title: r.title })}</button>}
        </>
      ) : (
        <>
          {r.picture !== null && <img key={r.id} src={pictureUrl(r.id, r.picture)} alt="" className="-mx-6 mt-2 aspect-[4/3] w-[calc(100%+3rem)] max-w-none bg-muted object-cover" />}
          <div className={cn("space-y-2", r.picture !== null ? "mt-5" : "mt-10 mb-6")}>
            <p className="text-muted-foreground">{upper(dayName(day))}</p>
            <Title>{r.title}</Title>
            <p className="text-muted-foreground">{meta(r)}{weekday(day) === 0 && state.prefs.lunches && `. ${t("plan.lasts")}`}</p>
            <TagLine recipe={r} />
            {r.favourite && <p className="flex items-center gap-1.5 text-muted-foreground"><HeartIcon on className="size-[1.1rem] text-signature" />{t("plan.favourite")}</p>}
            {pack && <p className="text-muted-foreground">{t("plan.sharesPack", { what: pack.name, day: weekdayName(pack.day) })}</p>}
          </div>
          <div className="mt-6 grid grid-cols-2 gap-2.5"><button type="button" className={outlineButton} onClick={no}>{t("plan.no")}</button><button type="button" className={inkButton} onClick={() => on(draft)}>{t("plan.yes")}</button></div>
          {days.length - at > 1 && <button type="button" className={cn(textButton, "mt-1 w-full justify-center")} onClick={() => finish(draft)}>{tn("plan.yesAll", days.length - at)}</button>}
        </>
      )}
    </Page>
  );
}
