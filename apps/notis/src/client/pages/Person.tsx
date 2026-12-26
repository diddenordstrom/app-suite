import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { Note, Person as PersonData, PersonPatch } from "@/shared/api";
import { newestFirst } from "@/shared/happened";
import { lineOf, parseList } from "@/shared/list";
import { plain } from "@/shared/markdown";
import { everyone, excerpts, families, familyOf, isGift, lastContact, nextDay, notesAbout, type Family, RHYTHMS, suggestions, threads, untagged, sameTown, townOffers, townsOf } from "@/shared/people";
import { parseTag, tagKey, tagName } from "@/shared/tags";
import { daysBetween, localDay } from "@/shared/when";
import { BackIcon } from "../components/icons";
import { headline, personPath, snooze, Topics } from "../components/Lead";
import { NewBar } from "../components/NewBar";
import { IconAction, inkButton, Page, textButton, Title } from "../components/Page";
import { agoLabel, birthdayLabel, dateLabel } from "../format";
import { t, tn } from "../i18n";
import { DayEditor } from "../components/DayEditor";
import { TagOlder } from "../components/TagOlder";
import { RenameTag } from "../components/RenameTag";
import { knownTags } from "../ops";
import { offerUndo, savePerson, useStore } from "../store";
import { cn } from "../ui";
import { Days } from "./Heap";

const quiet = "min-h-11 text-base text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring";

export function PersonPage() {
  const name = useParams().name ?? "";
  const { notes, people, loaded } = useStore();
  const navigate = useNavigate();
  const [justTalked, setJustTalked] = useState(false);
  const key = tagKey(parseTag(`@${name}`) ?? "@");
  const found = useMemo(() => {
    const p = everyone(notes, people).find((x) => tagKey(x.tag) === key);
    if (!p) return null;
    const only = excerpts(people);
    const about = notesAbout(notes, p).map((n) => only(n, p));
    const now = Date.now();
    return { p, about, last: lastContact(p, about), s: suggestions(notes, people, { now }).find((x) => tagKey(x.tag) === key), ahead: threads(about, localDay(now)).filter((x) => x.day > localDay(now)) };
  }, [notes, people, key]);

  const back = () => { if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1); else navigate("/folk", { replace: true }); };
  const family = found ? null : families(notes, people).find((f) => tagKey(f.tag) === key);
  if (family) return <FamilyPage family={family} notes={notes.filter((n) => n.tags.some((x) => tagKey(x) === key))} back={back} />;
  if (!found) return loaded ? <Page className="gap-4"><p className="mt-16 font-display text-xl">{t("person.missing")}</p><Link to="/folk" className={textButton}>{t("person.back")}</Link></Page> : null;
  const { p, about, last, s, ahead } = found;
  const label = tagName(p.tag);
  const own = familyOf(p);
  const kin = own && families(notes, people).some((f) => tagKey(f.tag) === tagKey(own)) ? own : null;
  const onto = `/lapp/ny?tagg=${encodeURIComponent(p.tag)}`;
  const gifts = about.filter(isGift);
  const lists = about.filter((n) => !isGift(n) && parseList(n.text));
  const rest = about.filter((n) => !gifts.includes(n) && !lists.includes(n));
  const talked = () => {
    const before = { contactAt: p.contactAt, snoozedUntil: p.snoozedUntil };
    void savePerson(p.tag, { contactAt: Date.now(), snoozedUntil: null });
    setJustTalked(true);
    offerUndo(t("person.noted"), () => { setJustTalked(false); void savePerson(p.tag, before); });
  };
  const today = localDay(Date.now());
  const next = p.days.flatMap((d) => { const n = nextDay(d, today); return n ? [{ label: d.label, on: n.on }] : []; }).sort((a, b) => (a.on < b.on ? -1 : 1))[0];
  const facts = [p.town, p.birthday && birthdayLabel(p.birthday), next && `${next.label} ${dateLabel(next.on)}`, last !== null && t("person.last", { ago: agoLabel(daysBetween(localDay(last), localDay(Date.now()))) })].filter(Boolean);

  return (
    <Page className="pb-32">
      <div><IconAction label={t("person.back")} onClick={back}><BackIcon /></IconAction></div>
      <Title className="mt-2 text-6xl tracking-tighter wrap-break-word">{label}</Title>
      {facts.length > 0 && <p className="mt-3 font-display text-lg leading-7 text-muted-foreground">{facts.join(". ")}.</p>}
      {kin && <Link to={personPath(kin)} className={cn(textButton, "self-start")}>{t("family.of", { name: tagName(kin) })}</Link>}

      <section className="rule-double mt-5 pt-5 pb-5">
        {justTalked ? (
          <>
            <h2 className="font-display text-3xl font-medium tracking-tight">{t("person.whatAbout")}</h2>
            <p className="mt-2 text-base text-muted-foreground">{t("person.whatAboutText")}</p>
            <div className="mt-1 flex gap-7"><Link to={`${onto}&rost=1`} className={textButton}>{t("person.tell")}</Link><Link to={onto} className={textButton}>{t("person.write")}</Link></div>
          </>
        ) : (
          <>
            {s ? <><h2 className="font-display text-3xl font-medium tracking-tight text-balance">{headline(s)}</h2><Topics s={s} /></> : <NextTime about={about} name={label} ahead={ahead[0]} />}
            <div className="mt-4 flex flex-col gap-1">
              {p.phone && <a href={`tel:${p.phone.replace(/[^+\d]/g, "")}`} className={inkButton}>{t("person.call", { name: label })}</a>}
              <div className="flex flex-wrap gap-x-7">
                {p.phone ? <><a href={`sms:${p.phone.replace(/[^+\d]/g, "")}`} className={textButton}>{t("person.text")}</a><button type="button" className={textButton} onClick={talked}>{t("person.talked")}</button></>
                  : <button type="button" className={cn(inkButton, "w-full")} onClick={talked}>{t("person.talked")}</button>}
                {s && <button type="button" className={quiet} onClick={() => snooze(s, p.snoozedUntil)}>{t("lead.notNow")}</button>}
              </div>
            </div>
          </>
        )}
      </section>

      {p.every === null && <KeepInTouch p={p} />}
      <Details key={p.tag} p={p} />
      {gifts.length > 0 && <Part title={t("person.gifts")}><Plain notes={gifts} /></Part>}
      {lists.length > 0 && <Part title={t("person.lists")}><Plain notes={lists} /></Part>}
      {rest.length > 0 && <Part title={tn("person.notes", rest.length)}><Days notes={rest} unsent={new Set()} /></Part>}
      <NewBar tag={p.tag} />
    </Page>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="border-t border-foreground pt-4 pb-6"><h2 className="font-display text-2xl font-medium tracking-tight">{title}</h2>{children}</section>;
const Plain = ({ notes }: { notes: Parameters<typeof Days>[0]["notes"] }) => (
  <ul className="mt-1 divide-y divide-border">{notes.map((n) => <li key={n.id}><Link to={`/lapp/${n.id}`} className="block py-3 font-display text-lg leading-7 focus-visible:outline-2 focus-visible:outline-ring">{lineOf(n.text) || n.text}</Link></li>)}</ul>
);

/** A last name several share: what is about them all, and who they are. Those who only have the name are unticked. */
function FamilyPage({ family: f, notes, back }: { family: Family; notes: Note[]; back: () => void }) {
  const [removing, setRemoving] = useState(false);
  const all = [...f.members, ...f.outside].sort((a, b) => a.tag.localeCompare(b.tag, "sv"));
  return (
    <Page className="pb-32">
      <div><IconAction label={t("person.back")} onClick={back}><BackIcon /></IconAction></div>
      <Title className="mt-2 text-6xl tracking-tighter wrap-break-word">{f.name}</Title>
      <p className="mt-3 font-display text-lg leading-7 text-muted-foreground text-pretty">{t("family.text", { name: f.name })}</p>
      <section className="rule-double mt-5 pt-4 pb-6">
        <h2 className="font-display text-2xl font-medium tracking-tight">{t("family.who")}</h2>
        <p className="mt-1 text-base text-muted-foreground">{t("family.whoText")}</p>
        <ul className="mt-2 divide-y divide-border border-b border-border">
          {all.map((p) => (
            <li key={p.tag} className="flex items-center">
              <label className="-ml-3 inline-flex size-12 shrink-0 cursor-pointer items-center justify-center"><input type="checkbox" checked={!p.outside} aria-label={t("family.belongs", { name: tagName(p.tag) })} onChange={() => void savePerson(p.tag, { outside: !p.outside })} className="size-5 accent-foreground" /></label>
              <Link to={personPath(p.tag)} className={cn("flex min-h-12 flex-1 items-center font-display text-xl focus-visible:outline-2 focus-visible:outline-ring", p.outside && "text-muted-foreground")}>{tagName(p.tag)}</Link>
            </li>
          ))}
        </ul>
      </section>
      {notes.length > 0 && <Part title={tn("person.notes", notes.length)}><Days notes={notes} unsent={new Set()} /></Part>}
      {notes.length > 0 && <button type="button" className={cn(quiet, "self-start text-left")} onClick={() => setRemoving(true)}>{t("rename.open", { tag: f.tag })}</button>}
      {removing && <RenameTag tag={f.tag} only="remove" onClose={() => setRemoving(false)} onDone={() => {}} />}
      <NewBar tag={f.tag} />
    </Page>
  );
}

/** Asked once per person. Most names in a heap are just names, so nobody is suggested before this is answered. */
function KeepInTouch({ p }: { p: PersonData }) {
  const answer = (every: number) => { void savePerson(p.tag, { every }); offerUndo(every ? t("keep.yes", { name: tagName(p.tag) }) : t("keep.no", { name: tagName(p.tag) }), () => void savePerson(p.tag, { every: null })); };
  const option = "min-h-11 rounded-full border border-border px-4 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
  return (
    <section className="border-t border-foreground pt-4 pb-5">
      <h2 className="font-display text-2xl font-medium tracking-tight">{t("keep.title")}</h2>
      <p className="mt-1 text-base text-muted-foreground text-pretty">{t("keep.text")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {([30, 90, 182] as const).map((d) => <button key={d} type="button" className={option} onClick={() => answer(d)}>{t(`every.${d}`)}</button>)}
        <button type="button" className={cn(option, "border-transparent px-2 text-muted-foreground")} onClick={() => answer(0)}>{t("keep.not")}</button>
      </div>
    </section>
  );
}

/** When nothing is due: what to pick up next time all the same. */
function NextTime({ about, name, ahead }: { about: Parameters<typeof notesAbout>[0]; name: string; ahead?: ReturnType<typeof threads>[number] }) {
  const latest = [...about].filter((n) => n.text && !isGift(n) && !parseList(n.text)).sort(newestFirst)[0];
  if (!latest) return <p className="font-display text-xl leading-8 text-muted-foreground text-pretty">{t("person.empty", { name })}</p>;
  const note = ahead?.note ?? latest;
  return (
    <>
      <h2 className="text-sm font-semibold text-muted-foreground">{t("person.nextTime")}</h2>
      <p className="mt-1 line-clamp-5 font-display text-2xl leading-8 italic">“{plain(note.text.slice(0, 600)).replace(/\s*[@#][\p{L}\p{N}_-]+(?=\s*$)/gu, "").replace(/@(?=\p{L})/gu, "")}”</p>
      {ahead && <p className="mt-2 text-base text-muted-foreground">{t("person.comesBack", { date: dateLabel(ahead.day) })}</p>}
    </>
  );
}

const fieldClass = "h-12 w-full border-0 border-b border-border bg-transparent text-base text-foreground outline-none focus:border-foreground";
const namesIn = (v: string) => v.split(",").flatMap((x) => parseTag(`@${x}`)?.slice(1) ?? []).slice(0, 10);

/** A field that is saved when it is left, and when the whole page is: a tap on "back" need not leave the field first. */
function Kept({ label, hint, value, save, clean = (v) => v.trim(), offers, ...input }: { label: string; hint?: string; value: string; save: (v: string, /** False when the page is being left. */ here: boolean) => void; clean?: (v: string) => string; /** What to pick from instead of writing it all. */ offers?: (v: string) => string[]; type?: string; maxLength?: number }) {
  const [text, setText] = useState(value);
  const keep = (here: boolean) => { const v = clean(text); setText(v); if (v !== value) save(v, here); };
  const picks = offers?.(text) ?? [];
  const latest = useRef(keep);
  useEffect(() => { latest.current = keep; });
  useEffect(() => () => latest.current(false), []);
  return (
    <div>
      <label className="block text-sm text-muted-foreground">{label}
        <input {...input} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => keep(true)} autoComplete="off" className={fieldClass} />
        {hint && <span className="mt-1.5 block">{hint}</span>}
      </label>
      {picks.length > 0 && (
        <div role="group" aria-label={t("person.offers", { label })} className="mt-2 flex flex-wrap gap-2">
          {picks.map((v) => <button key={v} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setText(v); if (v !== value) save(v, true); }} className="min-h-11 rounded-full border border-border px-4 text-base wrap-anywhere text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">{v}</button>)}
        </div>
      )}
    </div>
  );
}

/** Everything here is optional. */
function Details({ p }: { p: PersonData }) {
  const save = (patch: PersonPatch) => void savePerson(p.tag, patch);
  const navigate = useNavigate();
  const [renaming, setRenaming] = useState(false);
  const [asking, setAsking] = useState(false);
  const { notes, people, rules } = useStore();
  const towns = useMemo(() => townsOf(people.filter((x) => x.tag !== p.tag)), [people, p.tag]);
  const older = useMemo(() => (rules.people === "off" ? [] : untagged(notes, p.tag, knownTags({ notes, people }))), [notes, people, rules.people, p.tag]);
  /** A new name asks about the notes that already have it. Leaving the page saves the name without asking; the row below stays. */
  const saveNames = (also: string[], here: boolean) => {
    const added = also.filter((n) => !p.also.includes(n));
    save({ also });
    if (here && added.length && rules.people !== "off" && untagged(notes, p.tag, knownTags({ notes, people: [...people.filter((x) => x.tag !== p.tag), { ...p, also }] })).length) setAsking(true);
  };
  return (
    <details className="group border-t border-foreground py-1">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-base font-medium focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">{t("person.details")}<BackIcon className="size-5 -rotate-90 group-open:rotate-90" /></summary>
      <div className="grid gap-5 pt-2 pb-6">
        <label className="block text-sm text-muted-foreground">{t("person.every")}
          <select value={p.every ?? 0} onChange={(e) => save({ every: Number(e.target.value) })} className={fieldClass}>
            {RHYTHMS.map((d) => <option key={d} value={d}>{t(`every.${d}`)}</option>)}
          </select>
        </label>
        <Kept label={t("person.phone")} type="tel" maxLength={30} value={p.phone} clean={(v) => v.replace(/[^+\d ()-]/g, "").trim()} save={(phone) => save({ phone })} />
        <Kept label={t("person.town")} maxLength={80} value={p.town} clean={(v) => sameTown(towns, v)} offers={(v) => townOffers(towns, v)} save={(town) => save({ town })} />
        <Kept label={t("person.birthday")} type="date" value={p.birthday ?? ""} save={(v) => save({ birthday: v || null })} />
        <DayEditor days={p.days} save={(days) => save({ days })} />
        <Kept label={t("person.also")} hint={t("person.alsoHint")} maxLength={200} value={p.also.join(", ")} clean={(v) => namesIn(v).join(", ")} save={(v, here) => saveNames(namesIn(v), here)} />
        {older.length > 0 && <button type="button" className="min-h-11 justify-self-start text-left text-base font-medium text-signature focus-visible:outline-2 focus-visible:outline-ring" onClick={() => setAsking(true)}>{tn("older.open", older.length, { name: tagName(p.tag) })}</button>}
        {asking && older.length > 0 && <TagOlder key={p.also.join()} tag={p.tag} notes={older} onClose={() => setAsking(false)} />}
        <button type="button" className="min-h-11 justify-self-start text-base font-medium text-signature focus-visible:outline-2 focus-visible:outline-ring" onClick={() => setRenaming(true)}>{t("rename.open", { tag: tagName(p.tag) })}</button>
        {renaming && <RenameTag tag={p.tag} onClose={() => setRenaming(false)} onDone={(to) => navigate(to ? personPath(to) : "/folk", { replace: true })} />}
      </div>
    </details>
  );
}
