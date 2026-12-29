/** Connecting Audiobookshelf, and what comes of it. */
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type { HeardBook, Listening } from "@/shared/api";
import { api, ApiError, refresh, useAction, useQuery } from "../api";
import { fullDay, t, tn, type MsgKey } from "../i18n";
import { Ask, Back, ErrorLine, Fold, Screen, Switch, Waiting } from "../ui/kit";
import { Cover } from "../ui/Cover";
import { placeText } from "./Book";

const ago = (ms: number) => {
  const min = Math.floor((Date.now() - ms) / 60_000);
  if (min < 2) return t("abs.ago.now");
  if (min < 60) return tn("abs.ago.min", min);
  if (min < 60 * 24) return tn("abs.ago.hour", Math.floor(min / 60));
  return tn("abs.ago.day", Math.floor(min / 1440));
};

export function ListenPage() {
  const { data, error } = useQuery<Listening | null>("/listening");
  const [renew, setRenew] = useState(false);
  if (data === undefined) return <Waiting error={error} />;
  return data && !renew ? <Connected state={data} onRenew={() => setRenew(true)} /> : <Connect url={data?.url ?? ""} onDone={() => { setRenew(false); scrollTo(0, 0); }} />;
}

const WHY = ["address", "key", "away", "inside"];
function Connect({ url: now, onDone }: { url: string; onDone: () => void }) {
  const [url, setUrl] = useState(now);
  const [key, setKey] = useState("");
  const { run, busy, error } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      try { await api("POST", "/listening", { url, key: key.trim() }); } catch (err) { throw err instanceof ApiError && err.reason && WHY.includes(err.reason) ? new Error(t(`abs.error.${err.reason}` as MsgKey)) : err; }
      await refresh();
    }).then((ok) => { if (ok) onDone(); });
  };
  return (
    <Screen>
      <section className="tone-green block-tone relative flex flex-col gap-3.5 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-7">
        <Fold size={92} />
        <Back />
        <h1 className="display pr-11 text-[3.125rem]">{t("abs.title")}</h1>
        <p className="text-[1.0625rem] leading-snug">{t("abs.text")}</p>
      </section>
      <ul className="flex flex-col gap-4.5 px-5 pt-6.5">
        {([["abs.does1", "abs.does1Text", "var(--orange)"], ["abs.does2", "abs.does2Text", "var(--pink)"], ["abs.does3", "abs.does3Text", "var(--mint)"]] as const).map(([title, text, paper]) => (
          <li key={title} className="grid grid-cols-[28px_minmax(0,1fr)] gap-3.5">
            <svg width="28" height="34" viewBox="0 0 25 30" aria-hidden><path d="M0 0h14l11 11v19H0z" fill={paper} /><path d="M14 0v11h11z" fill="light-dark(#0c231b, #ffffff)" /></svg>
            <div><b className="text-[1.1875rem] leading-tight tracking-[-0.015em]">{t(title)}</b><p className="mt-0.5 text-muted-foreground">{t(text)}</p></div>
          </li>))}
      </ul>
      <form onSubmit={submit} className="flex flex-col gap-4.5 px-5 pt-8 pb-7">
        <div className="flex flex-col gap-1.5"><label htmlFor="abs-url" className="font-bold">{t("abs.url")}</label>
          <input id="abs-url" className="box" inputMode="url" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} required placeholder="https://" value={url} maxLength={300} aria-describedby="abs-url-text" onChange={(e) => setUrl(e.target.value)} />
          <span id="abs-url-text" className="text-[0.9375rem] text-muted-foreground">{t("abs.urlText")}</span></div>
        <div className="flex flex-col gap-1.5"><label htmlFor="abs-key" className="font-bold">{t("abs.key")}</label>
          <input id="abs-key" className="box" type="password" autoComplete="off" required placeholder={t("abs.keyExample")} value={key} maxLength={4000} aria-describedby="abs-key-text" onChange={(e) => setKey(e.target.value)} />
          <span id="abs-key-text" className="text-[0.9375rem] text-muted-foreground">{t("abs.keyText")}</span></div>
        <ErrorLine>{error}</ErrorLine>
        <button className="pill pill-orange" disabled={busy || !url.trim() || !key.trim()}>{t(busy ? "abs.going" : "abs.go")}</button>
        {now && <button type="button" className="quiet" onClick={onDone}>{t("common.cancel")}</button>}
        <p className="text-[0.9375rem] text-muted-foreground">{t("abs.reads")}</p>
      </form>
      <section className="tone-pink block-tone flex flex-col gap-3 px-5 pt-6.5 pb-7">
        <h2 className="heading">{t("abs.other")}</h2><p>{t("abs.otherText")}</p>
        <Link to="/goodreads" className="pill pill-line">{t("gr.title")}</Link>
      </section>
    </Screen>
  );
}

function Connected({ state, onRenew }: { state: Listening; onRenew: () => void }) {
  const { run, busy, error } = useAction();
  const flip = (what: "moves" | "shelves" | "asks") => void run(async () => { await api("PATCH", "/listening", { [what]: !state[what] }); await refresh(); });
  return (
    <Screen>
      <section className="tone-green block-tone relative flex flex-col gap-3 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-6">
        <Fold size={92} />
        <Back />
        <h1 className="display text-[3.125rem]">{t("abs.done")}</h1>
        <p className="text-[1.0625rem] leading-snug">{state.books.length ? tn("abs.found", state.books.length) : t("abs.foundNone")}</p>
        <div className="flex flex-wrap items-center justify-between gap-x-4 text-[0.9375rem]"><span className="[overflow-wrap:anywhere]">{state.url.replace(/^https?:\/\//, "")}{state.checkedAt && <><br />{t("abs.checked", { when: ago(state.checkedAt) })}</>}</span>
          {state.error !== "key" && <button type="button" className="quiet" disabled={busy} onClick={() => void run(async () => { await api("POST", "/listening/sync"); await refresh(); })}>{t("abs.again")}</button>}</div>
      </section>
      {state.error && <section className="tone-apricot block-tone flex flex-col gap-3 px-5 py-5"><p role="alert" className="font-bold">{t(state.error === "key" ? "abs.badKey" : "abs.isAway")}</p>{state.error === "key" && <button type="button" className="pill" onClick={onRenew}>{t("abs.keyExample")}</button>}</section>}
      {state.books.map((h) => <Playing key={h.book.id} heard={h} />)}
      <section className="flex flex-col px-5 pt-8">
        <h2 className="heading mb-2">{t("abs.we")}</h2>
        {(["moves", "shelves", "asks"] as const).map((w) => <div key={w} className="border-b-2 border-border py-3"><Switch label={t(`abs.${w}`)} text={t(`abs.${w}Text`)} on={state[w]} disabled={busy || (w !== "moves" && !state.moves)} onFlip={() => flip(w)} /></div>)}
        <ErrorLine>{error}</ErrorLine>
      </section>
      <Before />
      <div className="flex justify-center px-5 pt-4 pb-7"><Ask label={t("abs.off")} title={t("abs.off")} text={t("abs.offText")} yes={t("abs.off")} onYes={async () => { await api("DELETE", "/listening"); await refresh(); }} /></div>
    </Screen>
  );
}

/** A book, how far the bookmark has come, and how the tracks are counted. */
function Playing({ heard: h }: { heard: HeardBook }) {
  const { book } = h;
  const { run, busy, error } = useAction();
  const full = book.chapters ?? 100;
  const set = (change: { skip?: number; follow?: boolean }) => void run(async () => { await api("PATCH", `/listening/books/${book.id}`, change); await refresh(); });
  const yes = () => void run(async () => { await api("PATCH", `/books/${book.id}`, { chapters: h.suggested }); await api("PATCH", `/listening/books/${book.id}`, { follow: true }); await refresh(); });
  const round = "flex size-12 shrink-0 items-center justify-center rounded-full border-2 border-current text-2xl leading-none disabled:opacity-40";
  return (
    <section className="flex flex-col gap-3.5 px-5 pt-6">
      <Link to={`/bok/${book.id}`} className="grid grid-cols-[104px_minmax(0,1fr)] items-center gap-4.5">
        <Cover book={book} className="w-[104px]" />
        <span className="flex flex-col gap-2"><b lang="sv" className="text-[1.5625rem] leading-[1.02] tracking-[-0.03em]">{book.title}</b><span>{placeText(h.pos, book.chapters)}</span>
          <span aria-hidden className="block h-2 rounded-full bg-empty"><span className="block h-2 rounded-full bg-orange" style={{ width: `${(h.pos / full) * 100}%` }} /></span>
          <span className="text-[0.9375rem] text-muted-foreground">{t("abs.listened", { when: ago(h.at) })}</span></span>
      </Link>
      {h.over ? <Link to={`/bok/${book.id}/klar`} className="pill pill-orange">{t("abs.overGo")}</Link>
        : !h.follow ? <div className="tone-mist block-tone flex flex-col gap-3 p-4.5"><p>{t("abs.paused")}</p><button type="button" className="pill pill-line" disabled={busy} onClick={() => set({ follow: true })}>{t("abs.resume")}</button></div>
          : h.suggested !== null ? <div className="tone-apricot block-tone flex flex-col gap-3 p-4.5"><p className="text-lg leading-snug font-bold">{t("abs.suggest", { n: h.suggested })}</p><button type="button" className="pill" disabled={busy} onClick={yes}>{t("abs.suggestYes", { n: h.suggested })}</button><Link to={`/bok/${book.id}`} className="quiet">{t("abs.suggestNo")}</Link></div>
            : h.exact ? <div className="tone-mist block-tone flex flex-col gap-3 rounded-3xl p-4.5">
              <div><h2 className="subheading">{t("abs.right")}</h2><p className="mt-1 text-[0.9375rem]">{t("abs.rightText")}</p></div>
              <p aria-live="polite" className="text-center text-lg leading-snug">{t("abs.track", { track: h.track, tracks: h.tracks })}<br /><b className="text-2xl tracking-[-0.03em]">{t("abs.at", { n: h.pos })}</b></p>
              <div className="flex items-center justify-between gap-2.5"><button type="button" aria-label={t("abs.less")} className={round} disabled={busy || h.skip === 0} onClick={() => set({ skip: h.skip - 1 })}>−</button><span className="text-center text-[0.9375rem]">{tn("abs.skip", h.skip)}</span><button type="button" aria-label={t("abs.more")} className={round} disabled={busy || h.tracks - h.skip <= (book.chapters ?? 0)} onClick={() => set({ skip: h.skip + 1 })}>+</button></div>
            </div> : book.chapters !== null && <p className="tone-mist block-tone p-4.5">{t("abs.about")}</p>}
      <ErrorLine>{error}</ErrorLine>
    </section>
  );
}

function Before() {
  const [found, setFound] = useState<{ title: string; author: string; endedOn: string | null }[] | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const { run, busy, error } = useAction();
  return (
    <section className="flex flex-col gap-3 px-5 pt-8">
      <h2 className="heading">{t("abs.before")}</h2>
      <p>{t("abs.beforeText")}</p>
      <div role="status" className="font-bold empty:hidden">{done !== null ? tn("abs.beforeDone", done) : found && !found.length ? t("abs.beforeNone") : null}</div>
      {done === null && !!found?.length && <>
        <details className="tone-mist block-tone px-4.5"><summary className="min-h-12 cursor-pointer py-3 font-bold">{t("me.finished")} <span className="font-medium">{found.length}</span></summary><ul className="pb-3 [&>li:last-child]:border-0">{found.map((b, i) => <li key={i} className="border-b-2 border-border py-2.5"><b lang="sv">{b.title}</b><br /><span className="text-[0.9375rem] text-muted-foreground">{b.author}{b.endedOn && `, ${fullDay(b.endedOn)}`}</span></li>)}</ul></details>
        <button type="button" className="pill pill-orange" disabled={busy} onClick={() => void run(async () => { setDone((await api<{ count: number }>("POST", "/listening/finished")).count); await refresh(); })}>{tn("abs.beforeTake", found.length)}</button>
      </>}
      {!found && <button type="button" className="pill pill-line" disabled={busy} onClick={() => void run(async () => setFound((await api<{ books: NonNullable<typeof found> }>("GET", "/listening/finished")).books))}>{t(busy ? "abs.going" : "abs.beforeLook")}</button>}
      <ErrorLine>{error}</ErrorLine>
    </section>
  );
}
