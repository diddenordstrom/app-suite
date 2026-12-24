import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { MAX_TEXT } from "@/shared/api";
import { listText, makeList, parseList } from "@/shared/list";
import { mergeText } from "@/shared/rules";
import { parseTag, splitSentences } from "@/shared/tags";
import { audioUrl } from "../api";
import { Filing } from "../components/Filing";
import { BackIcon, ListIcon, MicIcon, TrashIcon } from "../components/icons";
import { ListEditor } from "../components/ListEditor";
import { recordingState } from "../components/NoteText";
import { IconAction, inkButton, Page, proseField, textButton, Title } from "../components/Page";
import { RecordBar } from "../components/RecordBar";
import { useKeyboard } from "../components/useKeyboard";
import { dayLabel } from "../format";
import { t, tn } from "../i18n";
import type { Recording } from "../recorder";
import { act, offerUndo, useStore } from "../store";
import { cn, Dialog, DialogActions } from "../ui";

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
 * The one view of a note: new or old, typed or spoken, read or changed. A new one becomes a note when it is saved,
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
  const [asking, setAsking] = useState(false);
  const [pieces, setPieces] = useState<string[] | null>(null);
  const [tag] = useState(() => (given ? null : parseTag(params.get("tagg") ?? "")));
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
      created.current = true;
      saveDraft("");
      void act({ kind: "text", id, text: now, tags: tag ? [tag] : [], createdAt: Date.now() });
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
    if (fresh && created.current && rules.ask) setAsking(true);
    else leave();
  };
  const heard = (r: Recording | null, kept: boolean) => {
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
    if (!r || !kept) { if (!latest.current.trim() && !kept) leave(); } else if (rules.ask) setAsking(true); else leave();
  };
  const change = (next: string) => { setText(next); if (!created.current) saveDraft(next); };
  const list = parseList(text);
  const toList = () => {
    const before = text;
    const made = listText(makeList(text));
    change(made);
    offerUndo(t("list.made"), () => change(before));
  };
  const sentences = list ? [] : splitSentences(text);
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
        <p className="text-sm text-muted-foreground" aria-live="polite">{!note ? t("note.new") : `${dayLabel(note.createdAt)}, ${text.trim() === note.text || !text.trim() ? t("note.saved") : t("note.saving")}`}</p>
        {note ? <IconAction label={t("common.delete")} onClick={() => { gone.current = true; void act({ kind: "remove", id }); offerUndo(t("note.deleted"), () => void act({ kind: "restore", note })); leave(); }}><TrashIcon /></IconAction> : <span className="size-11" />}
      </div>

      <div className="-mx-6 mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-6">
        {list ? <ListEditor list={list} save={change} /> : (
          // The field grows with its text: the hidden copy behind it sets the height.
          <label className="rule-double grid pt-4 font-display text-2xl leading-8 *:[grid-area:1/1]">
            <span className="sr-only">{t("note.text")}</span>
            <span aria-hidden="true" className="invisible min-h-24 whitespace-pre-wrap wrap-break-word">{text + " "}</span>
            <textarea autoFocus={!given && !recording} value={text} maxLength={MAX_TEXT} onChange={(e) => change(e.target.value)} placeholder={recording || state ? "" : t("note.placeholder")} className={`${proseField} resize-none overflow-hidden wrap-break-word`} />
          </label>
        )}
        {recording && <p className="font-display text-xl text-muted-foreground italic">{t("talk.listening")}</p>}
        {state && <p role="status" className="mt-1 font-display text-xl text-muted-foreground italic">{state}</p>}

        {note && given && <div className="mt-8 border-t border-border pt-5"><Filing note={note} before={save} /></div>}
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
        <div className="h-6" />
      </div>

      <div className="pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {recording ? <RecordBar onDone={heard} /> : (
          <div className="flex gap-3 border-t border-foreground pt-3">
            <BarButton label={t("note.speak")} onClick={() => setRecording(true)}><MicIcon className="size-6" /></BarButton>
            {!list && <BarButton label={t("list.make")} disabled={!text.trim()} onClick={toList}><ListIcon className="size-6" /></BarButton>}
            <button type="button" className={cn(inkButton, "w-auto flex-1 shrink")} disabled={!text.trim() && !note} onClick={done}>{t("common.done")}</button>
          </div>
        )}
      </div>

      <Dialog open={asking} onClose={leave} title={<span className="font-display text-2xl font-medium tracking-tight">{t("ask.title")}</span>} className="rounded-none sm:rounded-none">
        {note && <><p className="mb-5 line-clamp-3 font-display text-lg leading-7 text-muted-foreground">{note.text ? (list?.title ?? note.text) : t("ask.waiting")}</p><Filing note={note} before={save} inSheet /></>}
        <DialogActions className="mt-6 border-foreground"><button type="button" className={inkButton} onClick={leave}>{t("ask.save")}</button></DialogActions>
      </Dialog>
    </Page>
  );
}

const BarButton = ({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) =>
  <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className="inline-flex size-13 shrink-0 items-center justify-center border border-foreground disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:active:scale-95">{children}</button>;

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
