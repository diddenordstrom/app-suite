import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { MAX_TAG, type Note } from "@/shared/api";
import { related, suggestTags } from "@/shared/rules";
import { fixName, guessNames, parseTag, tagKey, tagOf, uniqueTags } from "@/shared/tags";
import { t } from "../i18n";
import { knownTags } from "../ops";
import { act, useStore } from "../store";
import { cn } from "../ui";
import { Happened } from "./Happened";
import { CloseIcon, LinkIcon, PlusIcon } from "./icons";
import { NotePicker, PickRow } from "./NotePicker";
import { lineOf } from "./NoteText";
import { textButton } from "./Page";
import { Reminder } from "./Reminder";

const DECLINED = "notis:declined";
const readDeclined = (): string[] => { try { return JSON.parse(localStorage.getItem(DECLINED) ?? "[]") as string[]; } catch { return []; } };
const chip = "inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * Where a note belongs: its tags and links, what the rules set and what they only suggest. The same on the note
 * and in the sheet that asks when a new one is saved. Every tap is saved at once.
 */
export function Filing({ note, before, inSheet }: { note: Note; /** Saves what is being typed first. */ before: () => void; inSheet?: boolean }) {
  const { notes, people, rules } = useStore();
  const known = useMemo(() => knownTags({ notes, people }), [notes, people]);
  const [input, setInput] = useState("");
  const [declined, setDeclined] = useState(readDeclined);
  const tagsNow = (tags: string[]) => { before(); void act({ kind: "update", id: note.id, tags }); };
  const linksNow = (links: string[]) => { before(); void act({ kind: "update", id: note.id, links }); };
  const addTag = (tag: string | null) => { if (tag) tagsNow(uniqueTags([...note.tags, known.map(tagOf).find((k) => tagKey(k) === tagKey(tag)) ?? tag])); setInput(""); };

  const typed = input.trim() && known.map(tagOf).filter((k) => tagKey(k).replace(/^[@#]/, "").startsWith(tagKey(input.trim()).replace(/^[@#]/, "")) && (!/^[@#]/.test(input) || k[0] === input[0])).filter((k) => !note.tags.some((x) => tagKey(x) === tagKey(k)));
  // Before there is a text to go by, the tags used the most lately.
  const offered = typed || (note.text ? suggestTags(note.text, note.tags, known, notes, rules) : known.map(tagOf).filter((k) => !note.tags.some((x) => tagKey(x) === tagKey(k))));
  const near = useMemo(() => (rules.links === "off" ? [] : related(note, notes, 3)), [note, notes, rules.links]);
  const linked = note.links.flatMap((id) => notes.find((n) => n.id === id) ?? []);
  const guess = rules.names === "suggest" ? guessNames(note.text, known).find((g) => !declined.includes(`${tagKey(g.heard)} ${tagKey(g.name)}`)) : undefined;
  const decline = () => {
    const next = [...declined, `${tagKey(guess!.heard)} ${tagKey(guess!.name)}`].slice(-200);
    setDeclined(next);
    try { localStorage.setItem(DECLINED, JSON.stringify(next)); } catch { /* asks again next time */ }
  };
  const small = "text-sm font-semibold text-muted-foreground";

  return (
    <div className="grid grid-cols-1 gap-5">
      {guess && (
        <div role="status">
          <p className="text-base">{t("note.guess", { heard: guess.heard, name: guess.name })}</p>
          <div className="flex gap-6">
            <button type="button" className={textButton} onClick={() => { before(); void act({ kind: "update", id: note.id, text: fixName(note.text, guess), base: note.text }); }}>{t("note.guessYes")}</button>
            <button type="button" className={cn(textButton, "text-muted-foreground")} onClick={decline}>{t("note.guessNo")}</button>
          </div>
        </div>
      )}
      <section>
        <h2 className={small}>{t("tags.title")}</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {note.tags.map((tag) => (
            <span key={tag} className={cn(chip, "gap-0 bg-signature-soft pr-0 font-medium text-signature-foreground")}>
              {inSheet ? tag : <Link to={`/?tagg=${encodeURIComponent(tag)}`} className="inline-flex min-h-11 items-center">{tag}</Link>}
              <button type="button" aria-label={t("note.removeTag", { tag })} onClick={() => tagsNow(note.tags.filter((x) => x !== tag))} className="inline-flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-ring"><CloseIcon className="size-3.5" /></button>
            </span>
          ))}
          {offered.slice(0, 6).map((tag) => <button key={tag} type="button" onClick={() => addTag(tag)} className={cn(chip, "border border-border pl-3 text-muted-foreground")}><PlusIcon className="size-4" />{tag}</button>)}
        </div>
        <form className="mt-1 flex border-b border-border focus-within:border-foreground" onSubmit={(e) => { e.preventDefault(); addTag(parseTag(input)); }}>
          <input value={input} maxLength={MAX_TAG + 1} onChange={(e) => setInput(e.target.value)} aria-label={t("tags.new")} placeholder={t("tags.new")} autoCapitalize="none" autoComplete="off" className="h-12 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground" />
          {input.trim() && <button type="submit" className={cn(textButton, "pl-3")}>{t("common.add")}</button>}
        </form>
      </section>
      <Happened note={note} before={before} />
      <Reminder note={note} before={before} />
      <section>
        <h2 className={small}>{t("links.title")}</h2>
        <ul>
          {linked.map((n) => (
            <li key={n.id} className="flex items-center gap-3 border-b border-border">
              <LinkIcon className="size-4 shrink-0 text-signature" />
              {inSheet ? <span className="line-clamp-2 flex-1 py-2.5 font-display text-lg leading-6">{lineOf(n)}</span>
                : <Link to={`/lapp/${n.id}`} className="flex min-h-12 flex-1 items-center focus-visible:outline-2 focus-visible:outline-ring"><span className="line-clamp-2 py-2 font-display text-lg leading-6">{lineOf(n)}</span></Link>}
              <button type="button" aria-label={t("links.remove", { note: lineOf(n) })} onClick={() => linksNow(note.links.filter((l) => l !== n.id))} className="-mr-3 inline-flex size-11 shrink-0 items-center justify-center text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"><CloseIcon className="size-3.5" /></button>
            </li>
          ))}
          {near.map(({ note: n }) => <li key={n.id}><PickRow text={lineOf(n)} onClick={() => linksNow([...note.links, n.id])} /></li>)}
        </ul>
        <div className="mt-1"><NotePicker not={[note.id, ...note.links]} onPick={(id) => linksNow([...note.links, id])} /></div>
      </section>
    </div>
  );
}
