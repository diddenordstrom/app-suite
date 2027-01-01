import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { marked } from "@/shared/rows";
import { TELL, DIARY, MAX_TEXT } from "@/shared/api";
import { anotherQuestion, QUESTIONS, questionOf } from "@/shared/diary";
import { noteTime } from "@/shared/happened";
import { lineOf, parseList } from "@/shared/list";
import { continueList, type Edit, toggleBox } from "@/shared/markdown";
import { mergeText } from "@/shared/rules";
import { parseTag, splitSentences, tagKey } from "@/shared/tags";
import { audioUrl } from "../api";
import { Filing } from "../components/Filing";
import { FormatRow } from "../components/FormatRow";
import { BackIcon, MicIcon, PictureIcon, TrashIcon } from "../components/icons";
import { ListEditor } from "../components/ListEditor";
import { Markdown } from "../components/Markdown";
import { recordingState } from "../components/NoteText";
import { Pictures } from "../components/Pictures";
import { IconAction, inkButton, Page, proseField, textButton, Title } from "../components/Page";
import { RecordBar } from "../components/RecordBar";
import { useKeyboard } from "../components/useKeyboard";
import { localDay } from "@/shared/when";
import { dayLabel } from "../format";
import { lang, t, tn } from "../i18n";
import { shrink } from "../pictures";
import { markToTell, storyIn } from "../lists";
import type { Recording } from "../recorder";
import { act, offerUndo, useStore } from "../store";
import { cn, Dialog, DialogActions, ErrorText } from "../ui";

const DRAFT = "notis:draft";
const readDraft = () => { try { return localStorage.getItem(DRAFT) ?? ""; } catch { return ""; } };
const saveDraft = (s: string) => { try { if (s) localStorage.setItem(DRAFT, s); else localStorage.removeItem(DRAFT); } catch { /* storage blocked */ } };

export function NotePage() {
  const { id } = useParams();
  const location = useLocation();
  const { notes, loaded } = useStore();
  if (id === "ny") return <OpenNote key={location.key} id={null} />;
  if (notes.some((n) => n.id === id)) return <OpenNote key={id} id={id!} />;
  if (!loaded) return null;
  return <Page className="gap-4"><p className="mt-16 font-display text-xl">{t("note.missing")}</p><Link to="/" className={textButton}>{t("note.back")}</Link></Page>;
}

/**
 * The one view of a note: new or old, typed or spoken, read or changed. It reads as print, and is the Markdown itself
 * from the moment it is tapped until it is left. A new one becomes a note when it is saved,
 * left or spoken into; from then on everything is saved as it happens.
 */
function OpenNote({ id: given }: { id: string | null }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { notes, rules, unsent } = useStore();
  useKeyboard();
  const [id] = useState(() => given ?? crypto.randomUUID());
  const note = notes.find((n) => n.id === id);
  const spoken = useRef(!given && params.get("rost") === "1");
  const [recording, setRecording] = useState(spoken.current);
  const [text, setText] = useState(() => (given ? note!.text : spoken.current ? "" : readDraft()));
  const area = useRef<HTMLTextAreaElement>(null);
  const [writing, setWriting] = useState(!given && !recording);
  const [format, setFormat] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [pieces, setPieces] = useState<string[] | null>(null);
  const [tag] = useState(() => (given ? null : parseTag(params.get("tagg") ?? "")));
  const diary = !!tag && tagKey(tag) === tagKey(DIARY);
  const [question, setQuestion] = useState(() => questionOf(localDay(Date.now())));
  /** Left the microphone for the keyboard: what little it heard is not meant to be kept. */
  const typing = useRef(false);
  /** The diary has its tag already, and is not to end in a form. */
  const ask = rules.ask && !diary;
  const created = useRef(!!given);
  /** The note's text as last seen here: what an edit is made on. */
  const seen = useRef(given ? note!.text : "");
  const gone = useRef(false);

  // A reload must not start recording again. Past the router on purpose: to it a new address is a new page.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("rost")) return;
    url.searchParams.delete("rost");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  // Text that came from elsewhere (a memo written down, a name put right) joins what is being typed.
  const theirs = note?.text;
  useEffect(() => {
    if (theirs === undefined || theirs === seen.current) return;
    const base = seen.current;
    seen.current = theirs;
    setText((mine) => (mine.trim() === theirs ? mine : mergeText(base, mine, theirs)));
  }, [theirs]);

  const latest = useRef(text);
  useEffect(() => { latest.current = text; });
  const save = () => {
    const now = latest.current.trim();
    if (gone.current || !now || now === seen.current) return;
    if (!created.current) {
      saveDraft("");
      const tags = tag ? [tag] : [];
      created.current = true;
      const story = storyIn(now, tags);
      void act({ kind: "text", id, text: story ?? now, tags: story ? [TELL, ...tags] : tags, createdAt: Date.now() });
      if (story) { seen.current = latest.current = story; setText(story); return; }
    } else void act({ kind: "update", id, text: now, base: seen.current });
    seen.current = now;
  };
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });
  // While it is written, after a pause; and when the page is left, whichever way.
  useEffect(() => { if (!created.current) return; const timer = setTimeout(() => saveRef.current(), 1500); return () => clearTimeout(timer); }, [text]);
  useEffect(() => {
    const onHide = () => { if (document.hidden && created.current) saveRef.current(); };
    document.addEventListener("visibilitychange", onHide);
    return () => { document.removeEventListener("visibilitychange", onHide); saveRef.current(); };
  }, []);

  const leave = () => { if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1); else navigate("/", { replace: true }); };
  const done = () => {
    const fresh = !given;
    save();
    if (fresh && created.current && ask) setAsking(true);
    else leave();
  };
  const heard = (r: Recording | null, finished: boolean) => {
    const kept = finished && !typing.current;
    typing.current = false;
    if (r) {
      const put = () => {
        // Typed text first: it is what the sound is added to.
        saveRef.current();
        created.current = true;
        void act({ kind: "voice", id, rec: crypto.randomUUID(), tags: tag ? [tag] : [], createdAt: Date.now() - Math.round(r.seconds * 1000), mime: r.mime, data: r.data });
      };
      if (kept) put();
      else if (r.seconds > 3) offerUndo(t("talk.discarded"), put);
    }
    setRecording(false);
    if (!spoken.current) return;
    // Came here to speak: saying it was the whole errand.
    spoken.current = false;
    if (!r || !kept) { if (!latest.current.trim() && !kept) leave(); } else if (ask) setAsking(true); else leave();
  };
  const change = (next: string) => { setText(next); if (!created.current) saveDraft(next); };
  const list = parseList(text);
  /** From reading to writing, at the place that was tapped. In one go: the keyboard only comes up inside the tap. */
  const write = (at?: number) => {
    flushSync(() => setWriting(true));
    const el = area.current;
    el?.focus({ preventScroll: true });
    if (at !== undefined) el?.setSelectionRange(at, at);
  };
  const writeInstead = () => {
    typing.current = true;
    spoken.current = false;
    // The microphone lets go when its bar leaves the page.
    setRecording(false);
    write();
  };
  const apply = (e: Edit) => {
    flushSync(() => change(e.text));
    area.current?.focus({ preventScroll: true });
    area.current?.setSelectionRange(e.start, e.end);
  };
  const addPictures = async (files: Iterable<File>) => {
    setProblem(null);
    for (const f of files) {
      try {
        const made = await shrink(f);
        // Typed text first, as with a memo: it is the note the picture goes in.
        saveRef.current();
        created.current = true;
        await act({ kind: "picture", id, ...made, tags: tag ? [tag] : [], createdAt: Date.now() });
      } catch { setProblem(t("picture.failed")); }
    }
  };
  // Splitting is for what was said in one breath, not for a document.
  const sentences = list || text.length > 1500 || /^(?:#{1,6} |[-*+] |\||```|> )/m.test(text) ? [] : splitSentences(text);
  const story = given && note ? storyIn(text, note.tags) : null;
  const reading = !writing && !!text.trim();
  const size = text.length > 600 ? "text-xl leading-8" : "text-2xl leading-8";
  // Speaking into an empty note: the whole page is for that.
  const speaking = recording && !text.trim() && !note?.pictures.length;
  const state = note && recordingState(note, unsent.has(id));

  if (pieces) return (
    <SplitView pieces={pieces} setPieces={setPieces} onCancel={() => setPieces(null)} onSave={() => {
      if (pieces.length > 1) { gone.current = true; void act({ kind: "split", id, pieces: pieces.map((p, i) => ({ id: i ? crypto.randomUUID() : id, text: p })) }); }
      leave();
    }} />
  );

  return (
    <Page className="h-[var(--screen-h,100dvh)] min-h-0 pb-0">
      <div className="flex items-center justify-between">
        <IconAction label={t("note.back")} onClick={leave}><BackIcon /></IconAction>
        <p className="text-sm text-muted-foreground" aria-live="polite">{!note ? t("note.new") : `${dayLabel(noteTime(note))}, ${text.trim() === note.text || !text.trim() ? t("note.saved") : t("note.saving")}`}</p>
        {note ? <IconAction label={t("common.delete")} onClick={() => { gone.current = true; void act({ kind: "remove", id }); offerUndo(t("note.deleted"), () => void act({ kind: "restore", note })); leave(); }}><TrashIcon /></IconAction> : <span className="size-11" />}
      </div>

      <div className={cn("-mx-6 mt-2 min-h-0 overflow-y-auto overscroll-contain px-6", speaking ? "max-h-1/2 shrink-0" : "flex-1")}>
        {diary && <Questions at={question} next={() => setQuestion(anotherQuestion(question))} large={speaking} onWrite={speaking ? writeInstead : undefined} />}
        {speaking ? !diary && <div className="rule-double pt-5" /> : list && !writing ? <ListEditor list={list} titled save={change} /> : (
          <div className={cn("rule-double font-display", size)}>
            {reading ? <Markdown text={text} heard={note ? marked({ text, tags: note.tags }, rules.listen).filter((p) => p.row === "open").map((p) => p.text).join("\n") : ""} onEdit={write} onTick={(at) => change(toggleBox(text, at))} /> : (
              // The field grows with its text: the hidden copy behind it sets the height.
              <label className="grid pt-4 *:[grid-area:1/1]">
                <span className="sr-only">{t("note.text")}</span>
                <span aria-hidden="true" className="invisible min-h-24 whitespace-pre-wrap wrap-break-word">{text + " "}</span>
                <textarea ref={area} autoFocus={writing} value={text} maxLength={MAX_TEXT} placeholder={recording || state || note?.pictures.length ? "" : t("note.placeholder")}
                  onChange={(e) => change(e.target.value)} onFocus={() => setWriting(true)} onBlur={() => setWriting(false)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.currentTarget.selectionStart !== e.currentTarget.selectionEnd) return;
                    const next = continueList(text, e.currentTarget.selectionStart);
                    if (next) { e.preventDefault(); apply(next); }
                  }}
                  onPaste={(e) => { const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/")); if (files.length) { e.preventDefault(); void addPictures(files); } }}
                  className={`${proseField} resize-none overflow-hidden wrap-break-word`} />
              </label>
            )}
          </div>
        )}
        {note && note.pictures.length > 0 && <Pictures note={note} />}
        <ErrorText>{problem}</ErrorText>
        {state && <p role="status" className="mt-1 font-display text-xl text-muted-foreground italic">{state}</p>}

        {story && <button type="button" className={cn(textButton, "mt-4 min-h-13 w-full border-t border-border font-semibold")} onClick={() => { markToTell(note!, story); seen.current = story; setText(story); }}>{t("todo.move", { list: t("tell.title") })}</button>}
        {note && given && <div className={cn("border-t border-border pt-5", !story && "mt-8")}><Filing note={note} before={save} /></div>}
        {note && given && note.recordings.length > 0 && !unsent.has(id) && (
          <section className="mt-6">
            <h2 className="mb-2 text-sm font-semibold text-muted-foreground">{t("note.listen")}</h2>
            {note.recordings.map((r) => (
              <div key={r.id} className="mb-2">
                <audio controls preload="none" src={audioUrl(id, r.id)} className="h-11 w-full" />
                {r.status === "failed" && <button type="button" className={textButton} onClick={() => void act({ kind: "retry", id, rec: r.id })}>{t("note.retry")}</button>}
              </div>
            ))}
          </section>
        )}
        {given && sentences.length > 1 && <button type="button" className={`${textButton} mt-4`} onClick={() => { save(); setPieces(sentences); }}>{t("note.split")}</button>}
        {!speaking && <div className="h-6" />}
      </div>

      <div className={cn("pb-[calc(1rem+env(safe-area-inset-bottom))]", speaking && "flex min-h-0 flex-1 flex-col")}>
        {recording ? <RecordBar onDone={heard} large={speaking} /> : (
          <>
          {format && writing && <FormatRow area={() => area.current} apply={apply} />}
          <div className="flex gap-2.5 border-t border-foreground pt-3">
            <BarButton label={t("note.speak")} onClick={() => { typing.current = false; setRecording(true); }}><MicIcon className="size-6" /></BarButton>
            <label title={t("picture.add")} className={cn(barClass, "cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring")}>
              <PictureIcon className="size-6" /><span className="sr-only">{t("picture.add")}</span>
              <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void addPictures(files); }} />
            </label>
            <BarButton label={t("format.title")} pressed={format && writing} keepFocus onClick={() => { if (writing) setFormat(!format); else { setFormat(true); write(text.length); } }}><span className="font-display text-xl font-medium">Aa</span></BarButton>
            <button type="button" className={cn(inkButton, "w-auto flex-1 shrink")} disabled={!text.trim() && !note} onClick={done}>{t("common.done")}</button>
          </div>
          </>
        )}
      </div>

      <Dialog open={asking} onClose={leave} title={<span className="font-display text-2xl font-medium tracking-tight">{t("ask.title")}</span>} className="rounded-none sm:rounded-none">
        {note && <><p className="mb-5 line-clamp-3 font-display text-lg leading-7 text-muted-foreground">{lineOf(note.text) || t(note.pictures.length ? "note.picture" : "ask.waiting")}</p><Filing note={note} before={save} inSheet /></>}
        <DialogActions className="mt-6 border-foreground"><button type="button" className={inkButton} onClick={leave}>{t("ask.save")}</button></DialogActions>
      </Dialog>
    </Page>
  );
}

/** Something to begin with, or to go on from when it gets quiet. None needs an answer. */
function Questions({ at, next, large, onWrite }: { at: number; next: () => void; large: boolean; onWrite?: () => void }) {
  return (
    <div className={cn(large ? "rule-double pt-5" : "pb-2")}>
      <p aria-live="polite" className={cn("font-display text-balance", large ? "text-3xl leading-10" : "text-xl leading-7 text-muted-foreground")}>{QUESTIONS[at][lang]}</p>
      <div className={cn("flex flex-wrap gap-x-7", large && "mt-2")}>
        {/* A tap leaves the keyboard up for whoever is writing. */}
        <button type="button" className={cn(textButton, "text-muted-foreground")} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={next}>{t("diary.next")}</button>
        {onWrite && <button type="button" className={textButton} onClick={onWrite}>{t("talk.instead")}</button>}
      </div>
    </div>
  );
}

const barClass = "inline-flex size-13 shrink-0 items-center justify-center border border-foreground motion-safe:active:scale-95";
/** `keepFocus`: a tap leaves the field being written in as it is, keyboard and all. */
const BarButton = ({ label, onClick, pressed, keepFocus, children }: { label: string; onClick: () => void; pressed?: boolean; keepFocus?: boolean; children: React.ReactNode }) => (
  <button type="button" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick} {...(keepFocus && { onPointerDown: (e) => e.preventDefault(), onMouseDown: (e) => e.preventDefault() })}
    className={cn(barClass, "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring", pressed && "bg-foreground text-background")}>{children}</button>
);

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
