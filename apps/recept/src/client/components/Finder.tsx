import { useId, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { DIFFICULTIES, type Recipe, type State } from "@/shared/api";
import { byLongestSince, cooked, filterRecipes, suggest } from "@/shared/recipes";
import { today } from "@/shared/week";
import { pictureUrl } from "../api";
import { recipeMeta } from "../format";
import { t, tn } from "../i18n";
import { HeartIcon, SearchIcon } from "./icons";
import { cn } from "../ui";
import { dishName, IconAction, textButton, tray, trayPiece } from "./Page";
import { TagFilter, TagLine } from "./Tags";

/** Search, tags and the recipes that fit, longest since first. The same in the list and when a day needs a dish. */
export function Finder({ state, row, choose }: { state: State; row: (r: Recipe, content: ReactNode) => ReactNode; /** A day one can be chosen for by chance, among those on show. */ choose?: string }) {
  const id = useId();
  // In the address, so the same list is there after a look at one of the recipes.
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const tags = params.getAll("tagg");
  const difficulty = DIFFICULTIES.find((d) => d === params.get("niva")) ?? null;
  const hearts = params.get("favorit") !== null;
  const [showHidden, setShowHidden] = useState(false);
  /** The ones offered so far, the present one last. */
  const [offered, setOffered] = useState<number[]>([]);
  const change = (q: string, ts: string[]) => setParams((old) => {
    const next = new URLSearchParams(old);
    next.delete("q"); next.delete("tagg");
    if (q) next.set("q", q);
    for (const x of ts) next.append("tagg", x);
    return next;
  }, { replace: true });
  // Other tags, another draw.
  const filters = [query, difficulty, hearts, ...tags].join(" ");
  const [drawnFor, setDrawnFor] = useState("");
  if (drawnFor !== filters) { setDrawnFor(filters); setOffered([]); }

  const day = today();
  const last = useMemo(() => cooked(state.meals, day), [state.meals, day]);
  const fit = byLongestSince(filterRecipes(state.recipes, query, tags, difficulty, hearts), state.meals, day);
  const hidden = fit.filter((r) => r.excluded).length;
  const shown = showHidden ? fit : fit.filter((r) => !r.excluded);

  // With tags chosen the user has said what they want, whatever the day.
  const draw = (not: number[]) => (choose ? suggest(shown, state.meals, day, choose, not, tags.length > 0 || difficulty !== null || hearts) : undefined);
  const offer = () => {
    // When all have been offered it starts over, though not with the same one again.
    const next = draw(offered) ?? draw(offered.slice(-1));
    if (next) setOffered(offered.includes(next.id) ? [next.id] : [...offered, next.id]);
  };
  const idea = shown.find((r) => r.id === offered.at(-1));
  const content = (r: Recipe) => (
    <span className="flex items-center gap-3.5">
      <span className="min-w-0 flex-1">
        <span className={dishName}>{r.title}{r.favourite && <><span className="sr-only">, {t("home.favourite")}</span><HeartIcon on className="ml-1.5 inline size-[1.1rem] align-[-0.1rem] text-signature" /></>}</span>
        <span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{recipeMeta(r, last.get(r.id)?.last)}</span>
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
        {(hearts || state.recipes.some((r) => r.favourite)) && <IconAction label={t("list.favourites")} pressed={hearts} className="-mr-2.5 text-signature" onClick={() => setParams((old) => { const next = new URLSearchParams(old); if (hearts) next.delete("favorit"); else next.set("favorit", "1"); return next; }, { replace: true })}><HeartIcon on={hearts} /></IconAction>}
      </div>
      <div className="mt-2 mb-3"><TagFilter recipes={shown} chosen={tags} onChange={(ts) => change(query, ts)} /></div>
      {state.recipes.some((r) => r.difficulty) && (
        <div role="group" aria-label={t("difficulty.title")} className={cn(tray, "mb-4")}>
          {DIFFICULTIES.map((d) => <button key={d} type="button" aria-pressed={difficulty === d} className={trayPiece(difficulty === d)} onClick={() => setParams((old) => { const next = new URLSearchParams(old); if (difficulty === d) next.delete("niva"); else next.set("niva", d); return next; }, { replace: true })}>{t(`difficulty.${d}`)}</button>)}
        </div>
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
          {(query || tags.length > 0 || difficulty || hearts) && <button type="button" className={textButton} onClick={() => setParams((old) => { const next = new URLSearchParams(old); for (const k of ["q", "tagg", "niva", "favorit"]) next.delete(k); return next; }, { replace: true })}>{t("list.clear")}</button>}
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
