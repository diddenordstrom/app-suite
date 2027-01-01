/** What the world reads just now, in a row to pull sideways. Nothing at all when Open Library hasn't answered. */
import { useNavigate } from "react-router-dom";
import type { Hot } from "@/shared/api";
import { api, useAction, useQuery } from "../api";
import { t } from "../i18n";
import { ErrorLine } from "./kit";
import { Cover, FoundCover } from "./Cover";

export function HotBooks() {
  const { data } = useQuery<Hot[]>("/trending");
  const navigate = useNavigate();
  const { run, busy, error } = useAction();
  if (!data?.length) return null;
  // As from a search: one that is new here is added when somebody wants to look at it.
  const open = ({ found, here }: Hot) => void run(async () => navigate(`/bok/${here?.id ?? (await api<{ id: number }>("POST", "/books", found)).id}`));
  return (
    <section>
      <h2 className="heading">{t("hot.title")}</h2>
      <p className="mt-1 text-[0.9375rem]">{t("hot.text")}</p>
      <ErrorLine>{error}</ErrorLine>
      <ul className="-mx-5 mt-3.5 flex gap-3.5 overflow-x-auto px-5 pb-2">{data.map((h) => {
        const { title, author } = h.here ?? h.found;
        return <li key={`${h.found.title}|${h.found.author}`} className="w-28 shrink-0"><button type="button" disabled={busy} onClick={() => open(h)} className="block w-full text-left focus-visible:-outline-offset-3 disabled:opacity-60">
          {h.here ? <Cover book={h.here} className="w-full" /> : <FoundCover found={h.found} className="w-full" />}
          <b className="mt-2 block text-[0.9375rem] leading-tight">{title}</b><span className="text-sm text-muted-foreground">{author}</span></button></li>;
      })}</ul>
    </section>
  );
}
