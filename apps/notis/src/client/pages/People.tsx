import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { MAX_TAG, type Person } from "@/shared/api";
import { everyone, families, lastContact, notesAbout, sameTown, suggestions, townsOf, whoIn } from "@/shared/people";
import { startsWord } from "@/shared/search";
import { parseTag, tagKey, tagName } from "@/shared/tags";
import { daysBetween, localDay } from "@/shared/when";
import { PlusIcon, SearchIcon } from "../components/icons";
import { headline, personPath } from "../components/Lead";
import { NewBar } from "../components/NewBar";
import { Page, textButton } from "../components/Page";
import { Tabs } from "../components/Tabs";
import { agoLabel } from "../format";
import { t, tn } from "../i18n";
import { savePerson, useStore } from "../store";
import { SegmentedControl } from "../ui";

/** More than fit on a screen: then those lately, and letters to find the way by. */
const MANY = 12;
interface Row { p: Person; days: number | null }

export function People() {
  const { notes, people, loaded } = useStore();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [view, setView] = useState<"people" | "families">("people");
  const { due, all, kin } = useMemo(() => {
    const now = Date.now();
    const list = everyone(notes, people).map((p): Row => {
      const last = lastContact(p, notesAbout(notes, p));
      return { p, days: last === null ? null : daysBetween(localDay(last), localDay(now)) };
    });
    return { kin: families(notes, people), due: suggestions(notes, people, { now }).slice(0, 3), all: list.sort((a, b) => a.p.tag.localeCompare(b.p.tag, "sv")) };
  }, [notes, people]);
  const typed = parseTag(`@${search}`);
  const exact = typed ? all.find(({ p }) => tagKey(p.tag) === tagKey(typed)) : undefined;
  const hits = search.trim() ? all.filter(({ p }) => [p.tag, ...p.also].some((n) => startsWord(n, search))) : all;
  // Who lives there, a group for each town; someone also found by name is only listed there.
  const named = new Set(hits.map(({ p }) => p.tag));
  const local = search.trim() ? whoIn(notes, people, search).filter(({ p }) => !named.has(p.tag)) : [];
  const towns = townsOf(local.map(({ p }) => p));
  const kinHits = kin.filter((f) => startsWord(f.name, search));
  const add = () => { if (typed && !exact) void savePerson(typed, {}); if (typed) navigate(personPath(exact?.p.tag ?? typed)); };
  const many = !search.trim() && all.length > MANY;
  const lately = many ? all.filter((x) => x.days !== null).sort((a, b) => a.days! - b.days!).slice(0, 5) : [];
  const letters = new Map<string, Row[]>();
  for (const x of hits) { const l = many ? tagName(x.p.tag).charAt(0).toLocaleUpperCase("sv") : ""; letters.set(l, [...(letters.get(l) ?? []), x]); }

  const addButton = typed && !exact && <button type="button" className={`${textButton} min-h-13 border-b border-border`} onClick={add}><PlusIcon className="size-4" />{t("people.addNamed", { name: tagName(typed) })}</button>;
  return (
    <Page className="pb-32">
      <Tabs />
      <h1 className="sr-only">{t("people.title")}</h1>
      <form className="sticky top-0 z-10 -mx-6 bg-background px-6 pt-[env(safe-area-inset-top)]" onSubmit={(e) => { e.preventDefault(); if (hits.length === 1 || exact) navigate(personPath((exact ?? hits[0]).p.tag)); else if (!hits.length && !local.length) add(); }}>
        <label className="flex h-14 items-center gap-2.5 border-b border-foreground text-muted-foreground focus-within:border-signature">
          <SearchIcon />
          <span className="sr-only">{t("people.search")}</span>
          <input type="search" value={search} maxLength={MAX_TAG} onChange={(e) => setSearch(e.target.value)} placeholder={t("people.search")} autoComplete="off" autoCapitalize="words"
            className="h-full min-w-0 flex-1 border-0 bg-transparent font-display text-lg text-foreground outline-none placeholder:text-muted-foreground" />
        </label>
      </form>
      {!local.length && addButton}
      {kin.length > 0 && !search.trim() && <SegmentedControl className="mt-4 flex w-full" aria-label={t("nav.sections")} value={view} onChange={setView} options={[{ value: "people", label: t("people.title") }, { value: "families", label: t("family.title") }]} />}

      {!search.trim() && view === "people" && due.length > 0 && (
        <section className="border-b border-foreground pt-5 pb-1">
          <h2 className="text-sm font-semibold text-muted-foreground">{t("people.due")}</h2>
          <ul>{due.map((s) => <li key={s.tag}><Link to={personPath(s.tag)} className="block py-2 font-display text-2xl leading-8 font-medium tracking-tight focus-visible:outline-2 focus-visible:outline-ring">{headline(s)}</Link></li>)}</ul>
        </section>
      )}
      {(view === "people" || search.trim()) && (
        <>
          {lately.length > 0 && <Group title={t("people.recent")}>{lately.map((x) => <PersonRow key={x.p.tag} {...x} />)}</Group>}
          {[...letters].map(([l, rows]) => <Group key={l} title={l}>{rows.map((x) => <PersonRow key={x.p.tag} {...x} />)}</Group>)}
        </>
      )}
      {towns.map((town) => <Group key={town} title={t("people.in", { town })}>{local.filter(({ p }) => sameTown([town], p.town) === town).map(({ p, last }) => <PersonRow key={p.tag} p={p} days={last === null ? null : daysBetween(localDay(last), localDay(Date.now()))} />)}</Group>)}
      {(view === "families" || (search.trim() && kinHits.length > 0)) && (
        <Group title={search.trim() ? t("family.title") : ""}>
          {kinHits.map((f) => <li key={f.tag}><Link to={personPath(f.tag)} className={rowClass}><span className="min-w-0 flex-1 font-display text-xl leading-7 wrap-break-word">{f.name}</span><span className="shrink-0 text-sm text-muted-foreground">{tn("family.members", f.members.length)}</span></Link></li>)}
        </Group>
      )}
      {!all.length && loaded && !search.trim() && <p className="pt-10 font-display text-xl leading-8 text-muted-foreground text-pretty">{t("people.empty")}</p>}
      {search.trim() && !hits.length && !local.length && !kinHits.length && <p className="pt-6 font-display text-lg text-muted-foreground">{t("people.none")}</p>}
      {local.length > 0 && addButton}
      <NewBar />
    </Page>
  );
}

const rowClass = "flex min-h-14 items-baseline gap-4 py-3 focus-visible:outline-2 focus-visible:outline-ring";
const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={title ? "pt-5" : ""}>{title && <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>}<ul className="divide-y divide-border border-b border-border">{children}</ul></section>
);
const PersonRow = ({ p, days }: Row) => (
  <li>
    <Link to={personPath(p.tag)} className={rowClass}>
      <span className="min-w-0 flex-1 font-display text-xl leading-7 wrap-break-word">{tagName(p.tag)}{p.town && <span className="text-muted-foreground">, {p.town}</span>}</span>
      <span className="shrink-0 text-sm text-muted-foreground">{days === null ? t("people.never") : agoLabel(days)}</span>
    </Link>
  </li>
);
