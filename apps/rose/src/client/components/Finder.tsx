import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { findPlaces, matches, PARKS_WORDS, plain, WALL, type Place } from "@/shared/places";
import { FIGURES, SIGNS } from "@/shared/sky";
import { factsOf } from "../format";
import { t } from "../i18n";
import { cn } from "../ui";
import { SearchIcon } from "./icons";

const list = WALL.map((p) => p.name).join(", ");
export const factsFor = (p: Place) => (p.routes.length > 1 ? t("wall.routes", { count: p.routes.length }) : factsOf(p.routes[0]));

/** What isn't a place, and its words to be found by. */
const EXTRAS = [
  { to: "/nationalparker", name: t("parks.title"), facts: t("parks.facts"), words: PARKS_WORDS },
  { to: "/stjarnbilder", name: t("sky.title"), facts: t("sky.facts"), words: `stjärntecken stjärnbilder zodiaken stjärnor rymden himlen star signs zodiac ${t("sky.title")}` },
  ...[...FIGURES, ...SIGNS].map((s) => ({ to: `/stjarnbilder/${s.id}`, name: t(`sign.${s.id}`), facts: t(`sign.${s.id}.when`), words: `${t(`sign.${s.id}`)} ${FIGURES.includes(s) ? t(`sign.${s.id}.when`) : ""} ${s.brightest} ${s.brightest === "Polaris" ? t("sky.polaris") : ""}` })),
];

/** Search with the places right under it. `floating` is the one on the map, where the label is for screen readers only. */
export function Finder({ floating = false, before, className }: { floating?: boolean; before?: ReactNode; className?: string }) {
  const [query, setQuery] = useState(""), [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null), navigate = useNavigate();
  const found = findPlaces(query), extras = EXTRAS.filter((e) => matches(e.words, query));
  const goTo = (where: string) => { setOpen(false); setQuery(""); navigate(where); }, begins = (name: string) => (plain(name).startsWith(plain(query.trim())) ? 0 : 1);
  // What is called what one has written comes first, and that is where Enter goes.
  const all = [...extras.map((e) => ({ id: e.to, name: e.name, facts: e.facts, to: e.to })), ...found.map((p) => ({ id: p.id as string, name: p.name, facts: factsFor(p), to: `/${p.id}` }))].sort((a, b) => begins(a.name) - begins(b.name));
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("focusin", away); };
  }, [open]);
  return (
    <div ref={box} className={cn("relative min-w-0", className)} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      <form role="search" onSubmit={(e) => { e.preventDefault(); if (query.trim() && all[0]) goTo(all[0].to); }}>
        <label htmlFor="find" className={floating ? "sr-only" : "mb-2 block font-semibold"}>{t("search.label")}</label>
        <div className={cn("flex h-14 items-center gap-2.5 px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring", floating ? "float cut" : "cut border-[1.5px] border-edge bg-card")}>
          {before}
          <SearchIcon className={cn("size-5", floating && "order-last")} />
          <input id="find" type="search" autoComplete="off" enterKeyHint="go" value={query} placeholder={floating ? t("search.label") : "Kebnekaise"} onChange={(e) => { setQuery(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onClick={() => setOpen(true)} className="h-full min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-muted-foreground" />
        </div>
      </form>
      {open && (all.length ? (
        <ul className="float absolute inset-x-0 top-full z-30 mt-2 cut p-2">
          {all.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => goTo(p.to)} className="flex min-h-13 w-full flex-wrap items-baseline justify-between gap-x-3 rounded-[1.2rem] px-3 py-2.5 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
                <span className="font-display text-[1.3rem] leading-tight font-medium">{p.name}</span>
                <span className="text-[0.95rem] text-muted-foreground">{p.facts}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p role="status" className="float absolute inset-x-0 top-full z-30 mt-2 cut px-4 py-3.5">{t("search.none", { query: query.trim(), places: list })} <Link to={`/egen?sok=${encodeURIComponent(query.trim())}`} className="inline-flex min-h-11 items-center font-semibold text-signature underline underline-offset-3">{t("search.world")}</Link></p>)}
    </div>
  );
}
