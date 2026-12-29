/** A leaf from a calendar with the day's book from Vi Läser. Nothing at all when they haven't answered. */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { BookTip } from "@/shared/api";
import { api, refresh, useAction, useQuery } from "../api";
import { locale, t } from "../i18n";
import { Cover, DrawnCover, FoundCover } from "./Cover";
import { useGrip } from "./grip";
import { ErrorLine } from "./kit";
import { RIBBON } from "./today";

const part = (day: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...o, timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

export function DayTip() {
  const { data } = useQuery<BookTip | null>("/tip");
  return data ? <Leaf tip={data} /> : null;
}

function Leaf({ tip }: { tip: BookTip }) {
  const navigate = useNavigate();
  const { run, busy, error } = useAction();
  const [going, setGoing] = useState<boolean | null>(null);
  const { here, found, status } = tip;
  const free = status === null || status === "want";
  const want = going ?? status === "want";
  const title = here?.title ?? tip.title;
  // As from a search: it is added when somebody wants it, or wants to look at it.
  const added = async () => here?.id ?? (await api<{ id: number }>("POST", "/books", found ?? { title: tip.title, author: tip.author })).id;
  const open = () => void run(async () => navigate(`/bok/${await added()}`));
  const put = (on: boolean) => {
    if (busy || on === want) return;
    setGoing(on);
    void run(async () => { const id = await added(); await (on ? api("PUT", `/books/${id}/reading`, { status: "want" }) : api("DELETE", `/books/${id}/reading`)); await refresh(); }).then(() => setGoing(null));
  };
  const grip = useGrip({ onDrop: ({ dy }) => { if (dy > 25) put(true); else if (dy < -10) put(false); }, onTap: () => put(!want) });
  const pulled = grip.held ? Math.max(-20, Math.min(70, grip.dy)) : 0;
  return (
    <section className="tone-pink block-tone mt-9 px-5.5 pt-6 pb-4">
      <h2 className="heading">{t("tip.title")}</h2>
      <p className="mt-1">{t("tip.from")}</p>
      <article className="relative mt-4 -rotate-[1.2deg] bg-paper text-paper-ink shadow-[5px_5px_0_var(--paper-line)]">
        <div aria-hidden className="flex justify-between bg-orange px-3.5 py-1.75">{Array.from({ length: 11 }, (_, i) => <i key={i} className="size-2.75 rounded-full bg-tone" />)}</div>
        <div className="px-4.5 pt-3.5 pb-2">
          <p className="flex items-end gap-2.5"><b className="text-[5.75rem] leading-[0.78] tracking-[-0.07em]">{part(tip.day, { day: "numeric" })}</b><span className="leading-tight"><b className="block">{part(tip.day, { month: "long" })}</b>{part(tip.day, { weekday: "long" })}</span></p>
          <button type="button" disabled={busy} onClick={open} className="mt-5 grid w-full grid-cols-[104px_minmax(0,1fr)] items-start gap-4 text-left">
            {here ? <Cover book={here} className="w-full" /> : found ? <FoundCover found={found} className="w-full" /> : <DrawnCover title={title} className="block aspect-[2/3] w-full rounded-[2px_5px_5px_2px]" />}
            <span className="min-w-0"><b lang="sv" className="block text-[1.75rem] leading-none tracking-[-0.045em] [overflow-wrap:anywhere] hyphens-auto">{title}</b><span className="mt-1.5 block">{tip.author}</span>{tip.quote && <q lang="sv" className="mt-3 block text-[1.0625rem] leading-snug italic">{tip.quote}</q>}</span>
          </button>
          {tip.by && <p className="mt-3.5 text-[0.9375rem]">{t("tip.by", { name: tip.by })}</p>}
          <a href={tip.url} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center gap-1.75 font-bold underline underline-offset-3">{t("tip.read")}<span className="sr-only">, {t("reviews.newTab")}</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden className="shrink-0"><path d="M9 5h10v10M19 5 6 18" /></svg></a>
        </div>
        {free && <button type="button" aria-pressed={want} aria-label={t(want ? "tip.unpull" : "tip.pull", { title })} {...grip.props} className="absolute top-0 right-4 w-16 cursor-grab touch-none select-none" style={{ height: (want ? 132 : 74) + pulled, transition: grip.held ? "none" : "height 340ms cubic-bezier(0.3, 1.5, 0.5, 1)" }}><span className="absolute inset-y-0 right-2 left-2 bg-green" style={{ clipPath: RIBBON(15) }} /></button>}
      </article>
      <div className="mt-3.5 flex min-h-12 flex-wrap items-center gap-x-4" aria-live="polite">
        {!free ? <b>{t(`tip.${status}`)}</b> : want ? <><b>{t("tip.saved")}</b><button type="button" className="quiet" disabled={busy} onClick={() => put(false)}>{t("tip.undo")}</button></> : <button type="button" className="quiet" disabled={busy} onClick={() => put(true)}>{t("tip.save")}</button>}
        <ErrorLine>{error}</ErrorLine>
      </div>
    </section>
  );
}
