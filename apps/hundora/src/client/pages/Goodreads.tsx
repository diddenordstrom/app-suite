/** Bringing a shelf from Goodreads: choose the file, see what is in it, and then save. */
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Import, Status } from "@/shared/api";
import { api, ApiError, refresh, useAction } from "../api";
import { fullDay, t, tn, type MsgKey } from "../i18n";
import { Back, Bookmarks, ErrorLine, Moment, Screen } from "../ui/kit";

const SHELVES: [Status, MsgKey][] = [["finished", "me.finished"], ["reading", "me.reading"], ["want", "me.want"], ["given_up", "me.givenUp"]];

export function GoodreadsPage() {
  const [csv, setCsv] = useState("");
  const [look, setLook] = useState<Import | null>(null);
  const [done, setDone] = useState<Import | null>(null);
  const { run, busy, error } = useAction();
  const send = async (path: string, text: string) => {
    try { return await api<Import>("POST", `/import/goodreads${path}`, { csv: text }); } catch (e) { throw e instanceof ApiError && e.status === 400 ? new Error(t("gr.wrong")) : e; }
  };
  const open = (file: File | undefined) => { if (file) void run(async () => { setLook(null); const text = await file.text(); setCsv(text); setLook(await send("/look", text)); }); };
  const save = () => void run(async () => { setDone(await send("", csv)); await refresh(); scrollTo(0, 0); });

  if (done) return (
    <Moment tone="tone-green">
      <div role="status" className="flex flex-1 flex-col justify-center gap-4"><h1 className="display text-[3.625rem]">{t("gr.done")}</h1><p className="text-lg leading-snug">{tn("gr.doneText", done.books.length)}</p></div>
      <Link to="/jag" replace className="pill pill-pink">{t("gr.toShelf")}</Link>
    </Moment>
  );
  const reviews = look?.books.filter((b) => b.note).length ?? 0;
  return (
    <Screen className="gap-5 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-8">
      <div><Back /><h1 className="display mt-2 text-[2.875rem]">{t("gr.title")}</h1></div>
      {!look && <>
        <p className="text-lg leading-snug">{t("gr.how")}</p>
        <ol className="flex flex-col gap-3">{(["gr.step1", "gr.step2", "gr.step3"] as const).map((s, i) => <li key={s} className="grid grid-cols-[34px_minmax(0,1fr)] items-baseline"><b aria-hidden className="text-2xl leading-none tracking-[-0.04em]">{i + 1}</b><span>{t(s)}</span></li>)}</ol>
      </>}
      <div aria-live="polite">
        <ErrorLine>{error}</ErrorLine>
        {busy && <p>{t(look ? "gr.saving" : "gr.reading")}</p>}
        {look && <section className="flex flex-col gap-3">
          <h2 className="heading">{look.books.length ? tn("gr.found", look.books.length) : t("gr.nothing")}</h2>
          {look.books.length > 0 && <p>{t("gr.who")}</p>}
          {look.books.some((b) => b.rounded) && <p>{t("gr.rounded")}</p>}
          {reviews > 0 && <p>{tn("gr.reviews", reviews)}.</p>}
          {SHELVES.map(([status, title]) => ({ title: t(title), books: look.books.filter((b) => b.status === status) })).filter((s) => s.books.length).map((s) => (
            <More key={s.title} title={s.title} n={s.books.length}>{s.books.map((b, i) => (
              <li key={i} className="flex items-center justify-between gap-3 border-b-2 border-border py-2.5"><span><b lang="sv" className="block leading-tight">{b.title}</b><span className="text-[0.9375rem] text-muted-foreground">{[b.author, b.endedOn && fullDay(b.endedOn), b.times > 1 && t("gr.times", { n: b.times })].filter(Boolean).join(", ")}</span></span>{b.rating !== null && <Bookmarks rating={b.rating} />}</li>))}
            </More>))}
          {look.not.length > 0 && <More title={tn("gr.not", look.not.length)}>{look.not.map((n, i) => <li key={i} className="border-b-2 border-border py-2.5"><b lang="sv">{n.title}</b> {t(`gr.why.${n.why}`, { shelf: n.shelf ?? "" })}</li>)}</More>}
          {look.already.length > 0 && <More title={tn("gr.already", look.already.length)}>{look.already.map((title, i) => <li key={i} lang="sv" className="border-b-2 border-border py-2.5">{title}</li>)}</More>}
        </section>}
      </div>
      <div className="mt-auto flex flex-col gap-2">
        {!!look?.books.length && <button type="button" className="pill pill-orange" disabled={busy} onClick={save}>{tn("gr.save", look.books.length)}</button>}
        {/* The field covers the button, so that a tap, the keyboard and a dropped file all reach it. */}
        <label className={`relative ${look ? "pill pill-line" : "pill pill-orange"} focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-ring`}>{t(look ? "gr.other" : "gr.choose")}
          <input type="file" accept=".csv,text/csv,text/comma-separated-values,application/vnd.ms-excel" disabled={busy} onChange={(e) => { open(e.target.files?.[0]); e.target.value = ""; }} className="absolute inset-0 size-full cursor-pointer opacity-0" />
        </label>
      </div>
    </Screen>
  );
}

const More = ({ title, n, children }: { title: string; n?: number; children: ReactNode }) => (
  <details className="tone-mist block-tone px-4.5"><summary className="min-h-12 cursor-pointer py-3 font-bold">{title}{n !== undefined && <span className="font-medium"> {n}</span>}</summary><ul className="pb-3 [&>li:last-child]:border-0">{children}</ul></details>
);
