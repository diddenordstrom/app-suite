import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { MAX_TAG, MAX_TEXT, type Note } from "@/shared/api";
import { type NameGuess, fixName, guessNames, isPerson, parseTag, retag, splitSentences, tagKey, tagName, uniqueTags } from "@/shared/tags";
import { audioUrl } from "../api";
import { BackIcon, CloseIcon, TrashIcon } from "../components/icons";
import { IconAction, inkButton, Page, proseField, textButton, Title } from "../components/Page";
import { dayLabel } from "../format";
import { t, tn } from "../i18n";
import { knownTags } from "../ops";
import { act, removeNote, useStore } from "../store";
import { cn } from "../ui";

const DECLINED = "notis:declined";
const readDeclined = (): string[] => { try { return JSON.parse(localStorage.getItem(DECLINED) ?? "[]") as string[]; } catch { return []; } };

export function NotePage() {
  const { id } = useParams();
  const { notes, loaded } = useStore();
  const note = notes.find((n) => n.id === id);
  if (note) return <OpenNote key={note.id} note={note} known={knownTags(notes)} />;
  if (!loaded) return null;
  return <Page className="gap-4"><p className="mt-16 font-display text-xl">{t("note.missing")}</p><Link to="/" className={textButton}>{t("note.back")}</Link></Page>;
}

function OpenNote({ note, known }: { note: Note; known: string[] }) {
  const navigate = useNavigate();
  const [text, setText] = useState(note.text);
  const [pieces, setPieces] = useState<string[] | null>(null);
  const [declined, setDeclined] = useState(readDeclined);

  // The text arriving from the server (a memo written down while it is open) shows, unless something was typed.
  const shown = useRef(note.text);
  useEffect(() => {
    if (note.text !== shown.current) { setText((cur) => (cur === shown.current ? note.text : cur)); shown.current = note.text; }
  }, [note.text]);

  // Saved when the page is left, whichever way; no save button to forget.
  const latest = useRef({ text, note });
  useEffect(() => { latest.current = { text, note }; });
  const save = () => {
    const { text, note } = latest.current;
    if (text.trim() && text.trim() !== note.text) void act({ kind: "update", id: note.id, text: text.trim() });
  };
  const skipSave = useRef(false);
  useEffect(() => {
    const onHide = () => { if (document.hidden) save(); };
    document.addEventListener("visibilitychange", onHide);
    return () => { document.removeEventListener("visibilitychange", onHide); if (!skipSave.current) save(); };
  }, []);

  // Back to the heap as it was (its tag and search), or to the start when the app was opened here.
  const back = () => { if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1); else navigate("/", { replace: true }); };
  const guess = note.voice ? guessNames(text, known).find((g) => !declined.includes(`${tagKey(g.heard)} ${tagKey(g.tag)}`)) : undefined;
  // Saved at once, so the person's tag shows right away.
  const fix = (g: NameGuess) => { const fixed = fixName(text, g); setText(fixed); void act({ kind: "update", id: note.id, text: fixed.trim() }); };
  /** Tags changed by hand go together with text that isn't saved yet, on top of the tags that text brings. */
  const changeTags = (f: (tags: string[]) => string[]) => {
    const typed = text.trim();
    if (typed && typed !== note.text) void act({ kind: "update", id: note.id, text: typed, tags: f(retag(note.tags, note.text, typed, known)) });
    else void act({ kind: "update", id: note.id, tags: f(note.tags) });
  };
  const decline = () => {
    const next = [...declined, `${tagKey(guess!.heard)} ${tagKey(guess!.tag)}`].slice(-200);
    setDeclined(next);
    try { localStorage.setItem(DECLINED, JSON.stringify(next)); } catch { /* asks again next time */ }
  };
  const sentences = splitSentences(text);

  if (pieces) return (
    <SplitView pieces={pieces} setPieces={setPieces} onCancel={() => setPieces(null)} onSave={() => {
      skipSave.current = true;
      if (pieces.length > 1) void act({ kind: "split", id: note.id, pieces: pieces.map((p, i) => ({ id: i ? crypto.randomUUID() : note.id, text: p })) });
      else if (pieces[0] !== note.text) void act({ kind: "update", id: note.id, text: pieces[0] });
      back();
    }} />
  );

  return (
    <Page>
      <div className="flex items-center justify-between">
        <IconAction label={t("note.back")} onClick={back}><BackIcon /></IconAction>
        <IconAction label={t("common.delete")} onClick={() => { skipSave.current = true; void removeNote(note); back(); }}><TrashIcon /></IconAction>
      </div>
      <p className="mt-4 text-sm text-muted-foreground">{dayLabel(note.createdAt)}</p>
      {/* The field grows with its text: the hidden copy behind it sets the height. */}
      <label className="rule-double mt-2 grid pt-4 font-display text-2xl leading-8 *:[grid-area:1/1]">
        <span className="sr-only">{t("note.text")}</span>
        <span aria-hidden="true" className="invisible min-h-24 whitespace-pre-wrap wrap-break-word">{text + " "}</span>
        <textarea value={text} maxLength={MAX_TEXT} onChange={(e) => setText(e.target.value)} className={`${proseField} resize-none overflow-hidden wrap-break-word`}
          placeholder={note.status === "waiting" ? t("note.waiting") : t("write.placeholder")} />
      </label>

      {guess && (
        <div className="mt-4 border-t border-border pt-2" role="status">
          <p className="pt-1 text-base">{t("note.guess", { heard: guess.heard, name: tagName(guess.tag) })}</p>
          <div className="flex gap-6">
            <button type="button" className={textButton} onClick={() => fix(guess)}>{t("note.guessYes")}</button>
            <button type="button" className={cn(textButton, "text-muted-foreground")} onClick={decline}>{t("note.guessNo")}</button>
          </div>
        </div>
      )}

      <TagEditor tags={note.tags} known={known} change={changeTags} />

      {note.hasAudio && (
        <div className="border-t border-border py-4">
          <p className="mb-2 text-sm text-muted-foreground">{t("note.listen")}</p>
          <audio controls preload="none" src={audioUrl(note.id)} className="h-11 w-full" />
          {note.status === "failed" && <button type="button" className={textButton} onClick={() => void act({ kind: "retry", id: note.id })}>{t("note.retry")}</button>}
        </div>
      )}
      {sentences.length > 1 && <div className="border-t border-border pt-2"><button type="button" className={textButton} onClick={() => setPieces(sentences)}>{t("note.split")}</button></div>}
    </Page>
  );
}

function TagEditor({ tags, known, change }: { tags: string[]; known: string[]; change: (f: (tags: string[]) => string[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [input, setInput] = useState("");
  const add = (tag: string | null) => {
    if (tag) change((old) => uniqueTags([...old, known.find((k) => tagKey(k) === tagKey(tag)) ?? tag]));
    setInput("");
    setAdding(false);
  };
  const has = new Set(tags.map(tagKey));
  const typed = input.replace(/^[@#]/, "").trim().toLocaleLowerCase("sv");
  const suggestions = known.filter((k) => !has.has(tagKey(k)) && (!input.startsWith("@") || isPerson(k)) && (!input.startsWith("#") || !isPerson(k)) && tagName(k).toLocaleLowerCase("sv").startsWith(typed)).slice(0, 8);
  return (
    <div className="mt-3 border-t border-border py-2">
      <div className="flex flex-wrap items-center gap-x-5">
        {tags.map((tag) => (
          <span key={tag} className="inline-flex items-center text-base font-medium text-signature">
            <Link to={`/?tagg=${encodeURIComponent(tag)}`} className="inline-flex min-h-11 items-center focus-visible:outline-2 focus-visible:outline-ring">{tag}</Link>
            <button type="button" aria-label={t("note.removeTag", { tag })} onClick={() => change((old) => old.filter((x) => tagKey(x) !== tagKey(tag)))} className="-mr-3 inline-flex size-11 items-center justify-center text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"><CloseIcon className="size-3.5" /></button>
          </span>
        ))}
        {!adding && <button type="button" className="min-h-11 text-base text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring" onClick={() => setAdding(true)}>{t("note.addTag")}</button>}
      </div>
      {adding && (
        <form onSubmit={(e) => { e.preventDefault(); add(parseTag(input)); }} className="pb-2">
          <label className="block text-sm text-muted-foreground">{t("note.newTag")}
            <span className="flex border-b border-foreground">
              <input autoFocus value={input} maxLength={MAX_TAG + 1} onChange={(e) => setInput(e.target.value)} autoCapitalize="none" autoComplete="off" className="h-12 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none" />
              <button type="submit" className={`${textButton} pl-3`}>{input.trim() ? t("common.add") : t("common.close")}</button>
            </span>
          </label>
          <div className="flex flex-wrap gap-x-5">{suggestions.map((s) => <button key={s} type="button" className={textButton} onClick={() => add(s)}>{s}</button>)}</div>
        </form>
      )}
    </div>
  );
}

function SplitView({ pieces, setPieces, onCancel, onSave }: { pieces: string[]; setPieces: (p: string[]) => void; onCancel: () => void; onSave: () => void }) {
  const join = (i: number) => setPieces([...pieces.slice(0, i - 1), `${pieces[i - 1]} ${pieces[i]}`, ...pieces.slice(i + 1)]);
  return (
    <Page>
      <div><IconAction label={t("common.cancel")} onClick={onCancel}><BackIcon /></IconAction></div>
      <Title className="mt-3">{t("note.splitTitle")}</Title>
      <p className="mt-2 mb-5 font-display text-lg text-muted-foreground">{t("note.splitText")}</p>
      <ol className="rule-double mb-8 divide-y divide-border">
        {pieces.map((p, i) => (
          <li key={`${i} ${p}`} className="py-3">
            {i > 0 && <button type="button" className="min-h-11 text-sm text-muted-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring" onClick={() => join(i)}>{t("note.join")}</button>}
            <p className="py-1 font-display text-xl leading-7 whitespace-pre-line wrap-break-word">{p}</p>
          </li>
        ))}
      </ol>
      <button type="button" className={`${inkButton} mt-auto`} onClick={onSave}>{tn("note.splitSave", pieces.length)}</button>
    </Page>
  );
}
