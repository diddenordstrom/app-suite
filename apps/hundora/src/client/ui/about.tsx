/** What a book is about, right under its title, so that one sees whether it is the right one. */
import { useState } from "react";
import type { About } from "@/shared/api";
import { api, useAction, useQuery } from "../api";
import { t } from "../i18n";
import { ErrorLine } from "./kit";

export const useAbout = (bookId: number) => useQuery<About>(`/books/${bookId}/about`).data;

/** Longer than this and it is cut, with the rest a tap away. */
const SHORT = 260;
const start = (s: string) => (s.length <= SHORT * 1.3 ? s : `${s.slice(0, SHORT).replace(/[\s,.;:–-]+\S*$/, "")} …`);

export function AboutBook({ bookId, about }: { bookId: number; about: About | undefined }) {
  const [open, setOpen] = useState(false);
  const [unfolded, setUnfolded] = useState<About | null>(null);
  const { run, busy, error } = useAction();
  const shown = about?.folded ? unfolded : about;
  if (!about || (!about.blurb && !about.folded)) return null;
  const short = shown?.blurb ? start(shown.blurb) : "";
  return (
    <section className="tone-mist block-tone px-5 pt-5 pb-3.5">
      <h2 className="subheading">{t("about.title")}</h2>
      {shown?.blurb ? <>
        <p className="mt-2 text-[1.0625rem] leading-normal whitespace-pre-line">{open ? shown.blurb : short}</p>
        <div className="flex min-h-11 items-center justify-between gap-4">
          {short !== shown.blurb ? <button type="button" className="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>{t(open ? "about.less" : "about.more")}</button> : <span />}
          <span className="text-sm text-muted-foreground">{t("about.from", { source: shown.from === "libris" ? "Libris" : "Open Library" })}</span>
        </div>
      </> : <>
        <p className="mt-2">{t("about.folded")}</p>
        <ErrorLine>{error}</ErrorLine>
        <button type="button" className="quiet" disabled={busy} onClick={() => void run(async () => setUnfolded(await api<About>("GET", `/books/${bookId}/about?unfold=1`)))}>{t("about.unfold")}</button>
      </>}
    </section>
  );
}
