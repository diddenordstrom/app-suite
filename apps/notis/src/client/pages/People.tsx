import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MAX_TAG } from "@/shared/api";
import { everyone, families, lastContact, notesAbout, suggestions } from "@/shared/people";
import { parseTag, tagKey, tagName } from "@/shared/tags";
import { daysBetween, localDay } from "@/shared/when";
import { headline, personPath } from "../components/Lead";
import { NewBar } from "../components/NewBar";
import { Page, textButton } from "../components/Page";
import { Tabs } from "../components/Tabs";
import { agoLabel } from "../format";
import { t, tn } from "../i18n";
import { savePerson, useStore } from "../store";

export function People() {
  const { notes, people, loaded } = useStore();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const { due, all, kin } = useMemo(() => {
    const now = Date.now();
    const list = everyone(notes, people).map((p) => {
      const last = lastContact(p, notesAbout(notes, p));
      return { p, days: last === null ? null : daysBetween(localDay(last), localDay(now)) };
    });
    return { kin: families(notes, people), due: suggestions(notes, people, { now }).slice(0, 3), all: list.sort((a, b) => a.p.tag.localeCompare(b.p.tag, "sv")) };
  }, [notes, people]);
  const add = () => {
    const tag = parseTag(`@${name}`);
    if (!tag) return;
    const old = all.find(({ p }) => tagKey(p.tag) === tagKey(tag));
    if (!old) void savePerson(tag, {});
    navigate(personPath(old?.p.tag ?? tag));
  };

  return (
    <Page className="pb-32">
      <Tabs />
      <h1 className="sr-only">{t("people.title")}</h1>
      {due.length > 0 && (
        <section className="border-b border-foreground pt-5 pb-1">
          <h2 className="text-sm font-semibold text-muted-foreground">{t("people.due")}</h2>
          <ul>{due.map((s) => <li key={s.tag}><Link to={personPath(s.tag)} className="block py-2 font-display text-2xl leading-8 font-medium tracking-tight focus-visible:outline-2 focus-visible:outline-ring">{headline(s)}</Link></li>)}</ul>
        </section>
      )}
      {all.length > 0 && (
        <ul className="divide-y divide-border border-b border-border">
          {all.map(({ p, days }) => (
            <li key={p.tag}>
              <Link to={personPath(p.tag)} className="flex min-h-14 items-baseline gap-4 py-3 focus-visible:outline-2 focus-visible:outline-ring">
                <span className="min-w-0 flex-1 font-display text-xl leading-7 wrap-break-word">{tagName(p.tag)}{p.town && <span className="text-muted-foreground">, {p.town}</span>}</span>
                <span className="shrink-0 text-sm text-muted-foreground">{days === null ? t("people.never") : agoLabel(days)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {kin.length > 0 && (
        <section className="pt-6">
          <h2 className="text-sm font-semibold text-muted-foreground">{t("family.title")}</h2>
          <ul className="divide-y divide-border border-b border-border">
            {kin.map((f) => (
              <li key={f.tag}>
                <Link to={personPath(f.tag)} className="flex min-h-14 items-baseline gap-4 py-3 focus-visible:outline-2 focus-visible:outline-ring">
                  <span className="min-w-0 flex-1 font-display text-xl leading-7 wrap-break-word">{f.name}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">{tn("family.members", f.members.length)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!all.length && loaded && <p className="pt-10 font-display text-xl leading-8 text-muted-foreground text-pretty">{t("people.empty")}</p>}
      <form className="mt-6" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <label className="block text-sm text-muted-foreground">{t("people.add")}
          <span className="flex border-b border-foreground">
            <input value={name} maxLength={MAX_TAG} onChange={(e) => setName(e.target.value)} autoComplete="off" className="h-12 min-w-0 flex-1 bg-transparent font-display text-lg text-foreground outline-none" />
            <button type="submit" disabled={!name.trim()} className={`${textButton} pl-3 disabled:opacity-45`}>{t("common.add")}</button>
          </span>
        </label>
      </form>
      <NewBar />
    </Page>
  );
}
