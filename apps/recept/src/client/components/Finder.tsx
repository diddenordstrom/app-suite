import { useId, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import type { Recipe, State } from "@/shared/api";
import { byLongestSince, cooked, filterRecipes, isHidden } from "@/shared/recipes";
import { today } from "@/shared/week";
import { recipeMeta } from "../format";
import { t, tn } from "../i18n";
import { SearchIcon } from "./icons";
import { dishName, textButton } from "./Page";
import { TagFilter, TagLine } from "./Tags";

/** Search, tags and the recipes that fit, longest since first. The same in the list and when a day needs a dish. */
export function Finder({ state, row }: { state: State; row: (r: Recipe, content: ReactNode) => ReactNode }) {
  const id = useId();
  // In the address, so the same list is there after a look at one of the recipes.
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const tags = params.getAll("tagg");
  const [showHidden, setShowHidden] = useState(false);
  const change = (q: string, ts: string[]) => setParams((old) => {
    const next = new URLSearchParams(old);
    next.delete("q"); next.delete("tagg");
    if (q) next.set("q", q);
    for (const x of ts) next.append("tagg", x);
    return next;
  }, { replace: true });

  const day = today();
  const last = useMemo(() => cooked(state.meals, day), [state.meals, day]);
  const fit = byLongestSince(filterRecipes(state.recipes, query, tags), state.meals, day);
  const hidden = fit.filter(isHidden).length;
  const shown = showHidden ? fit : fit.filter((r) => !isHidden(r));

  return (
    <>
      <div className="mt-4 flex items-center gap-2.5 border-b border-foreground focus-within:border-signature focus-within:shadow-[0_1px_0_var(--signature)]">
        <label htmlFor={id} aria-label={t("list.search")}><SearchIcon /></label>
        <input id={id} type="search" value={query} onChange={(e) => change(e.target.value, tags)} placeholder={t("list.search")} enterKeyHint="search"
          className="h-12 min-w-0 flex-1 bg-transparent font-display text-xl text-foreground outline-none placeholder:text-muted-foreground/75" />
      </div>
      <div className="mt-2 mb-3"><TagFilter recipes={shown} chosen={tags} onChange={(ts) => change(query, ts)} /></div>
      <section className="rule-double pt-1" aria-label={t("list.title")}>
        <div className="flex min-h-11 items-center justify-between text-muted-foreground">
          <span role="status">{tn("list.count", shown.length)}</span>
          {(query || tags.length > 0) && <button type="button" className={textButton} onClick={() => change("", [])}>{t("list.clear")}</button>}
        </div>
        <ul>
          {shown.map((r) => (
            <li key={r.id} className="border-t border-border">
              {row(r, <>
                <span className={dishName}>{r.title}</span>
                <span className="mt-0.5 block text-[0.95rem] text-muted-foreground">{recipeMeta(r, last.get(r.id)?.last)}</span>
                <TagLine recipe={r} className="mt-0.5" />
              </>)}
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
