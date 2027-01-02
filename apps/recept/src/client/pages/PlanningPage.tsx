import { useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { COLD_GROUPS, type Prefs, type Recipe, type State } from "@/shared/api";
import { isDiet, isOut } from "@/shared/diet";
import { asMeals, chanceOf, FIRST_DAYS, ideasFor, isTheme, planFor, served, servingsFor } from "@/shared/planning";
import { countTags } from "@/shared/recipes";
import { MAX_WEEKS, planSpan, type PlanSpan } from "@/shared/trips";
import { addDays, daysBetween, isDay, mondayOf, today, weekday, weekNumber } from "@/shared/week";
import { pictureUrl, planWeeks, savePrefs, setExcluded } from "../api";
import { HeartIcon } from "../components/icons";
import { Back, dishName, Foot, Heading, inkButton, outlineButton, Page, smallButton, textButton, Title, tray, trayPiece } from "../components/Page";
import { dayMonth, inWords, level, minutes, shortTitle, shortWeekday, upper, weekdayName } from "../format";
import { t, tn } from "../i18n";
import { drop, load, save } from "../keep";
import * as patch from "../patches";
import { quick } from "../store";
import { say } from "../toast";
import { cn, Dialog, DialogActions } from "../ui";

/** What has been swapped in the suggestion is kept on the phone, until it is taken. */
const DRAFT = "recept:forslag";
/** How long it is kept when nobody comes back to it. */
const KEPT_DAYS = 2;
/** Which days got a dish the last time, counted from Monday. */
const DAYS = "recept:dagar";
interface Draft { made: string; span: PlanSpan; /** 0 = Monday. */ on: number[]; theme?: string; dishes: Record<string, number>; /** Those that were said no to. */ no: number[]; /** How many times another suggestion was asked for. */ turn: number }
/** A kitchen with fewer dishes than this is no theme. */
const ENOUGH = 2;
const datesOf = ({ from, days }: PlanSpan) => Array.from({ length: days }, (_, n) => addDays(from, n));
const nth = (day: string) => (weekday(day) + 6) % 7;
const takenIn = (state: State) => new Set([...state.meals, ...state.notes].map((x) => x.date));

/** A dish for each of the days. The same on every phone of the household, as chance goes by who they are and which days it is for. */
function suggest(state: State, d: Omit<Draft, "dishes">): Draft {
  const now = today(), taken = takenIn(state), days = datesOf(d.span).filter((x) => x >= now && d.on.includes(nth(x)) && !taken.has(x));
  const chance = chanceOf([Math.min(...state.members.map((m) => m.id)), d.span.from, d.span.days, d.on.join(""), d.theme, d.turn].join("|"));
  const weeks = Array.from({ length: Math.ceil(d.span.days / 7) }, () => d.theme);
  const plan = (recipes: Recipe[]) => planFor(recipes, state.meals, now, days, d.span.from, weeks, state.prefs, chance);
  const fresh = plan(state.recipes.filter((r) => !d.no.includes(r.id)));
  // When nearly everything has been said no to, those come again.
  return { ...d, dishes: Object.keys(fresh).length < days.length ? plan(state.recipes) : fresh };
}
/** What was kept, without what has been planned or taken out of the cookbook since. */
function mended(state: State, d: Draft): Draft {
  const now = today(), taken = takenIn(state), fit = new Set(state.recipes.filter((r) => !isOut(r)).map((r) => r.id)), on = new Set(state.meals.filter((m) => m.date >= now).map((m) => m.recipeId));
  return { ...d, dishes: Object.fromEntries(Object.entries(d.dishes).filter(([day, id]) => day >= now && !taken.has(day) && fit.has(id) && !on.has(id))) };
}
/** What was swapped before, while it is for the same days, or else a suggestion. Worked out from what is known now, as news from the server can come after the page. */
function current(state: State, kept: Draft | null, week?: string): Draft {
  const now = today(), old = kept?.span && daysBetween(kept.made, now) <= KEPT_DAYS ? mended(state, kept) : null;
  const span = planSpan(state, now, week);
  // One that was begun goes on, also when days of it have been filled by hand meanwhile.
  if (old && Object.keys(old.dishes).length && old.span.days === span.days && !!old.span.shop === !!span.shop && (old.span.from === span.from || (!week && !!span.shop))) return old;
  return suggest(state, { made: now, span, on: load<number[]>(DAYS) ?? FIRST_DAYS, no: [], turn: 0 });
}

export function PlanningPage({ state }: { state: State }) {
  const [params] = useSearchParams(), asked = params.get("v"), week = isDay(asked) && mondayOf(asked) >= mondayOf(today()) ? mondayOf(asked) : undefined;
  return <Suggestion key={week ?? ""} state={state} week={week} />;
}

/** All of the days on one page, chosen already. What isn't wanted is swapped, and one tap puts the rest on the menu. */
function Suggestion({ state, week }: { state: State; week?: string }) {
  const navigate = useNavigate(), now = today();
  const [changed, setChanged] = useState(() => load<Draft>(DRAFT)), draft = useMemo(() => current(state, changed, week), [state, changed, week]);
  const set = (d: Draft) => { setChanged(d); save(DRAFT, d); };
  const [swapping, setSwapping] = useState<string | null>(null), [editing, setEditing] = useState(false);
  const { span, dishes } = draft, dates = datesOf(span), weeks = Math.ceil(span.days / 7), taken = takenIn(state);
  const all = [...Object.keys(dishes), ...state.meals.map((m) => m.date)], of = (id: number) => state.recipes.find((r) => r.id === id);
  const meta = (r: Recipe, day: string) => [r.minutes && minutes(r.minutes), level(r), t("recipe.servings", { n: servingsFor(day, state.prefs, all) })].filter(Boolean).join(", ");
  /** Other dishes for a day, as it is with the rest of them. */
  const ideas = (d: Draft, day: string) => {
    const rest = Object.fromEntries(Object.entries(d.dishes).filter(([x]) => x !== day)), meals = [...state.meals, ...asMeals(rest, state.prefs, all)];
    const find = (no: number[]) => ideasFor(state.recipes, meals, now, { day, late: daysBetween(span.from, day) >= 7, theme: d.theme }, no, state.prefs, chanceOf(`${day}|${no.join()}`));
    const now_ = d.dishes[day], not = now_ === undefined ? [] : [now_], more = find([...d.no, ...not]);
    return more.length ? more : find(not);
  };
  const change = (next: Draft, text: string) => { const before = draft; setSwapping(null); set(next); say({ text, go: { label: t("recipe.cookedUndo"), run: () => set(before) } }); };
  const without = (day: string) => Object.fromEntries(Object.entries(dishes).filter(([d]) => d !== day));
  const swap = (day: string, r: Recipe) => change({ ...draft, dishes: { ...dishes, [day]: r.id }, no: [...draft.no, dishes[day]!] }, t("propose.swapped", { title: shortTitle(r.title), day: weekdayName(day) }));
  /** A no for good, where it is thought of; something else takes its place. */
  const never = (day: string, r: Recipe) => {
    const next = ideas(draft, day)[0], before = draft;
    setSwapping(null);
    set({ ...draft, dishes: next ? { ...dishes, [day]: next.id } : without(day) });
    void quick(() => setExcluded(r.id, true), patch.recipe(r.id, { excluded: true, favourite: false }), { done: { text: t("plan.neverDone", { title: shortTitle(r.title) }), go: { label: t("recipe.cookedUndo"), run: () => { set(before); void quick(() => setExcluded(r.id, false), patch.recipe(r.id, { excluded: false })); } } } });
  };
  const take = () => {
    const meals = Object.entries(dishes).map(([date, recipeId]) => ({ date, recipeId, servings: servingsFor(date, state.prefs, all) })), last = dates.at(-1)!;
    const start = mondayOf(span.from), count = daysBetween(start, mondayOf(last)) / 7 + 1, mondays = Array.from({ length: count }, (_, w) => addDays(start, w * 7));
    // Kept until the server has it, so that no choices are lost with the connection.
    void quick(() => planWeeks(start, count, meals), patch.all((s) => ({ ...s, periods: [...new Set([...s.periods, ...mondays])] }), ...meals.map((m) => patch.withMeal(state, m)))).then((ok) => { if (ok) drop(DRAFT); });
    navigate(`/planera/klart?fran=${span.from}&till=${last}`, { replace: true });
  };
  const title = weeks > 1 ? t("propose.titleMany", { n: weeks }) : span.from <= now ? t("propose.titleThis") : daysBetween(now, span.from) <= 8 ? t("propose.title") : t("propose.titleWeek", { n: weekNumber(addDays(span.from, 1)) });
  const at = swapping ? of(dishes[swapping] ?? -1) : undefined;

  const row = (day: string) => {
    const r = of(dishes[day] ?? -1), there = r ? [] : served(day, state.meals, state.recipes);
    if (!r && !there.length) return null;
    return (
      <li key={day} className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-3 border-t border-border py-2.5">
        <span className="self-start pt-1 leading-tight"><span className="block text-[0.95rem] text-muted-foreground">{shortWeekday(day).toLocaleLowerCase()}</span><span className="block text-[1.35rem] leading-6 font-semibold tabular-nums">{Number(day.slice(8))}</span></span>
        {r ? (
          <>
            <Link to={`/recept/${r.id}?port=${servingsFor(day, state.prefs, all)}`} className="min-w-0 py-0.5 focus-visible:outline-2 focus-visible:outline-ring">
              <span className={dishName}>{r.title}{r.favourite && <><span className="sr-only">, {t("home.favourite")}</span><HeartIcon on className="ml-1.5 inline size-[1.1rem] align-[-0.1rem] text-signature" /></>}</span>
              <span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{meta(r, day)}</span>
            </Link>
            <button type="button" aria-haspopup="dialog" aria-label={t("propose.swapOf", { title: r.title })} className={smallButton} onClick={() => setSwapping(day)}>{t("propose.swap")}</button>
          </>
        ) : <span className="col-span-2 min-w-0 py-0.5"><span className={cn(dishName, "text-muted-foreground")}>{there.map((x) => x.recipe.title).join(", ")}</span><span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{t("propose.there")}</span></span>}
      </li>
    );
  };
  return (
    <Page className="pb-0">
      <div><Back to="/veckan" /></div>
      <Title className="mt-1">{title}</Title>
      <div className="mt-1 mb-2 flex items-center justify-between gap-3"><span className="text-muted-foreground">{t("shop.span", { from: dayMonth(span.from), to: dayMonth(dates.at(-1)!) })}</span><button type="button" aria-haspopup="dialog" className={textButton} onClick={() => setEditing(true)}>{t("propose.change")}</button></div>
      {Array.from({ length: weeks }, (_, w) => dates.slice(w * 7, w * 7 + 7)).map((some, w) => {
        const open = some.filter((d) => d >= now && dishes[d] === undefined && !taken.has(d));
        return (
          <section key={some[0]} className={cn(w > 0 && "mt-6")}>
            {weeks > 1 && <Heading>{t("shop.span", { from: dayMonth(some[0]!), to: dayMonth(some.at(-1)!) })}</Heading>}
            <ul className={cn("border-b border-border", weeks > 1 && "mt-2")}>{some.map(row)}</ul>
            <p className="mt-2.5 text-[0.95rem] text-muted-foreground text-pretty empty:hidden">{[open.length > 0 && open.length < 7 && t("propose.open", { days: inWords(open.map(weekdayName)) }), w > 0 && t("propose.later")].filter(Boolean).join(" ")}</p>
          </section>
        );
      })}
      {!Object.keys(dishes).length && <p className="mt-4 font-display text-xl">{t("plan.noMore")}</p>}
      <button type="button" className={cn(textButton, "mt-1 mb-4 self-start")} onClick={() => set(suggest(state, { ...draft, turn: draft.turn + 1, no: [...draft.no, ...Object.values(dishes)] }))}>{t("propose.other")}</button>
      <Foot className="mt-auto pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <button type="button" disabled={!Object.keys(dishes).length} className={inkButton} onClick={take}>{weeks > 1 ? t("propose.takeMany", { n: weeks }) : t("propose.take")}</button>
      </Foot>

      {swapping && at && (
        <Dialog open onClose={() => setSwapping(null)} title={t("propose.inPlaceOf", { day: upper(weekdayName(swapping)), title: shortTitle(at.title) })}>
          <ul>
            {ideas(draft, swapping).slice(0, 3).map((r) => (
              <li key={r.id} className="border-b border-border">
                <button type="button" onClick={() => swap(swapping, r)} className="flex w-full items-center gap-3.5 py-3 text-left focus-visible:outline-2 focus-visible:outline-ring">
                  <span className="min-w-0 flex-1"><span className={dishName}>{r.title}</span><span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{meta(r, swapping)}</span></span>
                  {r.picture !== null && <img src={pictureUrl(r.id, r.picture)} alt="" className="size-16 shrink-0 rounded-md bg-muted object-cover" />}
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-1.5 flex flex-wrap gap-x-6">
            <Link to={`/veckan/${swapping}?forslag=${week ?? ""}`} className={textButton}>{t("propose.own")}</Link>
            <button type="button" className={textButton} onClick={() => change({ ...draft, dishes: without(swapping) }, t("propose.opened", { day: upper(weekdayName(swapping)) }))}>{t("plan.leaveOpen")}</button>
          </div>
          <button type="button" className={cn(textButton, "text-muted-foreground")} onClick={() => never(swapping, at)}>{t("plan.never", { title: shortTitle(at.title) })}</button>
        </Dialog>
      )}
      {editing && <Edit state={state} draft={draft} set={set} ideas={ideas} onClose={() => setEditing(false)} />}
    </Page>
  );
}

/** Which days, and more of something. Nobody has to open it. */
function Edit({ state, draft, set, ideas, onClose }: { state: State; draft: Draft; set: (d: Draft) => void; ideas: (d: Draft, day: string) => Recipe[]; onClose: () => void }) {
  const { span, on, theme } = draft, { shopping } = state.prefs, now = today(), taken = takenIn(state);
  const tags = countTags(state.recipes.filter((r) => !isOut(r))).filter((x) => x.count >= ENOUGH && isTheme(x.tag)).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).map((x) => x.tag);
  const chip = (yes: boolean) => cn("min-h-11 rounded-md border font-semibold focus-visible:outline-2 focus-visible:outline-ring", yes ? "border-foreground bg-foreground text-background" : "border-border");
  /** The other days keep what they have. */
  const toggle = (n: number) => {
    const next = on.includes(n) ? on.filter((x) => x !== n) : [...on, n], days = datesOf(span).filter((d) => nth(d) === n && d >= now && !taken.has(d));
    save(DAYS, next);
    let d: Draft = { ...draft, on: next, dishes: Object.fromEntries(Object.entries(draft.dishes).filter(([x]) => nth(x) !== n)) };
    if (next.includes(n)) for (const day of days) { const r = ideas(d, day)[0]; if (r) d = { ...d, dishes: { ...d.dishes, [day]: r.id } }; }
    set(d);
  };
  const last = (weeks: number) => { void quick(() => savePrefs({ people: state.prefs.people, lunches: state.prefs.lunches, weeks }), patch.prefs({ weeks })); set(suggest(state, { ...draft, span: { ...span, days: weeks * 7 } })); };
  return (
    <Dialog open onClose={onClose} title={t("propose.edit")}>
      <p className="mb-2.5 font-semibold">{t("propose.days")}</p>
      <div role="group" aria-label={t("propose.days")} className="grid grid-cols-7 gap-1.5">{datesOf({ ...span, days: 7 }).map((d) => <button key={d} type="button" aria-pressed={on.includes(nth(d))} aria-label={weekdayName(d)} className={chip(on.includes(nth(d)))} onClick={() => toggle(nth(d))}>{shortWeekday(d).toLocaleLowerCase()}</button>)}</div>
      {!span.shop && <><p className="mt-5 mb-2.5 font-semibold">{t("plan.weeks")}</p><div role="group" aria-label={t("plan.weeks")} className={tray}>{Array.from({ length: MAX_WEEKS }, (_, i) => i + 1).map((n) => <button key={n} type="button" aria-pressed={span.days === n * 7} className={trayPiece(span.days === n * 7)} onClick={() => last(n)}>{n}</button>)}</div></>}
      <p className="mt-5 mb-2.5 font-semibold">{t("propose.more")}</p>
      <div role="group" aria-label={t("propose.more")} className="flex flex-wrap gap-2">{[undefined, ...tags].map((tag) => <button key={tag ?? ""} type="button" aria-pressed={theme === tag} className={cn(chip(theme === tag), "px-3.5 text-[0.95rem]")} onClick={() => set(suggest(state, { ...draft, theme: tag }))}>{tag ? upper(tag) : t("plan.mixed")}</button>)}</div>
      <div className="mt-5 flex items-center justify-between gap-4 border-t border-border pt-2"><span className="text-pretty">{shopping ? tn("propose.shops", shopping.every, { day: weekdayName(shopping.from) }) : t("propose.noShop")}</span><Link to="/installningar#inkop" className={textButton}>{shopping ? t("propose.change") : t("propose.saySo")}</Link></div>
      <p className="py-2 text-[0.95rem] text-muted-foreground text-pretty">{basis(state.prefs)} <Link to="/installningar#middagarna" className="font-semibold text-signature focus-visible:outline-2 focus-visible:outline-ring">{t("meal.change")}</Link></p>
      <DialogActions><button type="button" className={inkButton} onClick={onClose}>{t("propose.show")}</button></DialogActions>
    </Dialog>
  );
}
/** What the plan goes by, in a sentence, so that it can be seen without being asked for. */
function basis({ people, lunches, frozen, avoid, lactoseFree }: Prefs): string {
  const cold = COLD_GROUPS.filter((g) => frozen[g]).map((g) => t(g === "seafood" ? "plan.seafood" : `cold.${g}`).toLocaleLowerCase());
  const without = [...avoid.map((a) => (isDiet(a) ? t(`diet.${a}`).toLocaleLowerCase() : a)), ...(lactoseFree ? [t("diet.lactoseWord")] : [])];
  return `${tn(lunches ? "plan.forLunch" : "plan.for", people)} ${cold.length ? t("plan.frozen", { what: inWords(cold) }) : t("plan.fresh")}${without.length ? ` ${t("plan.without", { what: inWords(without) })}` : ""}`;
}

/** What it became, and the way to what comes next: the shopping. */
export function PlannedPage({ state }: { state: State }) {
  const [params] = useSearchParams(), from = params.get("fran"), to = params.get("till");
  if (!isDay(from) || !isDay(to)) return <Navigate to="/veckan" replace />;
  const meals = state.meals.filter((m) => m.date >= from && m.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  return (
    <Page>
      <Title className="mt-12">{t("propose.done")}</Title>
      <p className="mt-2 mb-5 text-muted-foreground text-pretty">{tn("propose.doneText", meals.length)}</p>
      <div className="grid gap-2.5"><Link to="/handla" className={inkButton}>{t("propose.toShop")}</Link><Link to={`/veckan?v=${from}`} className={outlineButton}>{t("propose.notNow")}</Link></div>
      <section className="mt-7"><Heading>{t("propose.became")}</Heading>
        <ul className="mt-2">{meals.map((m) => <li key={m.id} className="grid grid-cols-[4rem_minmax(0,1fr)] items-baseline gap-2 border-t border-border py-2.5"><span className="text-muted-foreground">{shortWeekday(m.date).toLocaleLowerCase()} {Number(m.date.slice(8))}</span><span className="font-display text-xl leading-snug">{state.recipes.find((r) => r.id === m.recipeId)?.title}</span></li>)}</ul>
      </section>
    </Page>
  );
}
