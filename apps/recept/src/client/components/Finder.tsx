import { useId, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { DIFFICULTIES, type Recipe, type State } from "@/shared/api";
import { byLongestSince, cooked, filterRecipes, suggest } from "@/shared/recipes";
import { isOut } from "@/shared/diet";
import { DESSERT, isSide, STARTER } from "@/shared/tags";
import { today } from "@/shared/week";
import { pictureUrl } from "../api";
import { recipeMeta, unfitText, upper } from "../format";
import { t, tn } from "../i18n";
import { HeartIcon, SearchIcon } from "./icons";
import { cn } from "../ui";
import { dishName, IconAction, smallButton, textButton, tray, trayPiece } from "./Page";
import { TagFilter, TagLine } from "./Tags";

/** Search, tags and the recipes that fit, longest since first. The same in the list and when a day needs a dish. */
export function Finder({ state, row, choose }: { state: State; row: (r: Recipe, content: ReactNode) => ReactNode; /** A day one is chosen for: by chance too, among those on show. */ choose?: { day: string; /** Starters and desserts are on show from the start. */ sides: boolean } }) {
  const id = useId();
  // In the address, so the same list is there after a look at one of the recipes.
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const tags = params.getAll("tagg");
  const difficulty = DIFFICULTIES.find((d) => d === params.get("niva")) ?? null;
  const hearts = params.get("favorit") !== null;
  const [showHidden, setShowHidden] = useState(false);
  /** The ones offered so far, the present one last. */
  const offered = params.getAll("bjuden").map(Number);
  const update = (what: (next: URLSearchParams) => void) => setParams((old) => { const next = new URLSearchParams(old); what(next); return next; }, { replace: true });
  // Other filters, another draw.
  const filter = (what: (next: URLSearchParams) => void) => update((next) => { next.delete("bjuden"); what(next); });
  const toggle = (key: string, value: string, on: boolean) => filter((next) => { if (on) next.delete(key); else next.set(key, value); });
  const change = (q: string, ts: string[]) => filter((next) => {
    next.delete("q"); next.delete("tagg");
    if (q) next.set("q", q);
    for (const x of ts) next.append("tagg", x);
  });

  const day = today();
  const last = useMemo(() => cooked(state.meals, day), [state.meals, day]);
  const all = byLongestSince(filterRecipes(state.recipes, query, tags, difficulty, hearts), state.meals, day);
  // A day is mostly in need of a dinner, so what goes with one waits behind a button. Who searches has said what they want.
  const sides = choose && !query ? all.filter((r) => isSide(r) && (showHidden || !isOut(r))).length : 0;
  const withSides = params.has("tillbehor") ? params.get("tillbehor") === "1" : !!choose?.sides;
  const fit = sides && !withSides ? all.filter((r) => !isSide(r)) : all;
  const hidden = fit.filter((r) => isOut(r)).length;
  const shown = showHidden ? fit : fit.filter((r) => !isOut(r));

  // With tags chosen the user has said what they want, whatever the day.
  const draw = (not: number[]) => (choose ? suggest(shown, state.meals, day, choose.day, not, tags.length > 0 || difficulty !== null || hearts) : undefined);
  const offer = () => {
    // When all have been offered it starts over, though not with the same one again.
    const next = draw(offered) ?? draw(offered.slice(-1));
    if (next) update((p) => { if (offered.includes(next.id)) p.delete("bjuden"); p.append("bjuden", String(next.id)); });
  };
  const idea = shown.find((r) => r.id === offered.at(-1));
  const content = (r: Recipe) => (
    <span className="flex items-center gap-3.5">
      <span className="min-w-0 flex-1">
        <span className={dishName}>{r.title}{r.favourite && <><span className="sr-only">, {t("home.favourite")}</span><HeartIcon on className="ml-1.5 inline size-[1.1rem] align-[-0.1rem] text-signature" /></>}</span>
        <span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{recipeMeta(r, last.get(r.id)?.last)}</span>
        {r.unfit && <span className="block text-[0.95rem] font-semibold">{upper(unfitText(r.unfit))}</span>}
        <TagLine recipe={r} className="mt-0.5" />
      </span>
      {r.picture !== null && <img src={pictureUrl(r.id, r.picture)} alt="" loading="lazy" decoding="async" className="size-20 shrink-0 rounded-md bg-muted object-cover" />}
    </span>
  );

  return (
    <>
      <div className="mt-4 flex items-center gap-2.5 border-b border-foreground focus-within:border-signature focus-within:shadow-[0_1px_0_var(--signature)]">
        <label htmlFor={id} aria-label={t("list.search")}><SearchIcon /></label>
        <input id={id} type="search" value={query} onChange={(e) => change(e.target.value, tags)} placeholder={t("list.search")} enterKeyHint="search"
          className="h-12 min-w-0 flex-1 bg-transparent font-display text-xl text-foreground outline-none placeholder:text-muted-foreground/75" />
        {(hearts || state.recipes.some((r) => r.favourite)) && <IconAction label={t("list.favourites")} pressed={hearts} className="-mr-2.5 text-signature" onClick={() => toggle("favorit", "1", hearts)}><HeartIcon on={hearts} /></IconAction>}
      </div>
      <div className="mt-2 mb-3"><TagFilter recipes={shown} chosen={tags} onChange={(ts) => change(query, ts)} /></div>
      {state.recipes.some((r) => r.difficulty) && (
        <div role="group" aria-label={t("difficulty.title")} className={cn(tray, "mb-4")}>
          {DIFFICULTIES.map((d) => <button key={d} type="button" aria-pressed={difficulty === d} className={trayPiece(difficulty === d)} onClick={() => toggle("niva", d, difficulty === d)}>{t(`difficulty.${d}`)}</button>)}
        </div>
      )}
      {sides > 0 && (
        <button type="button" aria-pressed={withSides} className={cn(smallButton, "mb-4 self-start", withSides && "bg-foreground text-background")}
          onClick={() => filter((next) => {
            next.set("tillbehor", withSides ? "0" : "1");
            // Without them nothing would be left of their own categories.
            if (withSides) { const keep = tags.filter((x) => x !== STARTER && x !== DESSERT); next.delete("tagg"); for (const x of keep) next.append("tagg", x); }
          })}>
          {t("list.sides")}<span className="ml-1.5 text-sm font-normal">{sides}</span>
        </button>
      )}
      {draw([]) && (
        <div className="mb-4 rounded-md bg-muted px-4 py-2" role="status">
          {idea && row(idea, content(idea))}
          <button type="button" className={textButton} onClick={offer}>{idea ? t("suggest.another") : t("suggest.one")}</button>
        </div>
      )}
      <section className="border-t-2 border-foreground pt-1" aria-label={t("list.title")}>
        <div className="flex min-h-11 items-center justify-between text-muted-foreground">
          <span role="status">{tn("list.count", shown.length)}</span>
          {(query || tags.length > 0 || difficulty || hearts) && <button type="button" className={textButton} onClick={() => filter((next) => { for (const k of ["q", "tagg", "niva", "favorit"]) next.delete(k); })}>{t("list.clear")}</button>}
        </div>
        <ul>
          {shown.map((r) => (
            <li key={r.id} className="border-t border-border">
              {row(r, content(r))}
            </li>
          ))}
        </ul>
        {!shown.length && <p className="border-t border-border py-5 font-display text-xl">{t("list.none")}</p>}
        {hidden > 0 && <button type="button" className={textButton} onClick={() => setShowHidden(!showHidden)}>{showHidden ? t("list.hide") : tn("list.hidden", hidden)}</button>}
      </section>
    </>
  );
}
export const rowClass = "block w-full py-3 text-left focus-visible:outline-2 focus-visible:outline-ring";
